import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { app, nativeTheme, session as electronSession, WebContentsView } from 'electron'
import type { BrowserWindow, WebContents } from 'electron'
import { isWebUrl } from '../../shared/browser'
import type {
  BrowserBounds,
  BrowserContentSource,
  BrowserDownload,
  BrowserEvalResult,
  BrowserFindOptions,
  BrowserFindResult,
  BrowserFindStopAction,
  BrowserHistoryEntry,
  BrowserPageSnapshot,
  BrowserScreenshot,
  BrowserTab
} from '../../shared/browser'
import { BROWSER_IPC } from '../../shared/browser'
import { BrowserDownloads } from './downloads'
import { BrowserHistoryStore, DEFAULT_BROWSER_PROFILE } from './history'
import {
  clickScript,
  collectMatchesScript,
  fillScript,
  focusScript,
  normalizeMatches,
  normalizeSnapshotElements,
  SNAPSHOT_SCRIPT
} from './page'

const PARTITION = 'persist:odela-browser'
const BROWSER_BACKGROUND = { light: '#f3f0e8', dark: '#161618' } as const
const MIN_ZOOM = 0.25
const MAX_ZOOM = 3
const FIND_TIMEOUT_MS = 1_200
const MAX_EVAL_LENGTH = 200_000
const MAX_CONTENT_BYTES = 5 * 1024 * 1024

const KEY_CODES: Record<string, string> = {
  Enter: 'Enter',
  Escape: 'Escape',
  Tab: 'Tab',
  Space: 'Space',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown'
}

interface TabState {
  id: string
  view: WebContentsView
  bounds: BrowserBounds
  visible: boolean
}

interface FoundInPageResultLike {
  requestId: number
  matches: number
  activeMatchOrdinal: number
}

interface FindCounts {
  matches: number
  activeMatchOrdinal: number
}

export interface BrowserHostOptions {
  /** Overrides the app userData root, mostly for tests. */
  userDataDir?: string
}

export class BrowserHost {
  readonly #window: BrowserWindow
  readonly #tabs = new Map<string, TabState>()
  readonly #history: BrowserHistoryStore
  readonly #downloads: BrowserDownloads
  readonly #screenshotDir: string
  #activeId: string | null = null
  #bounds: BrowserBounds = { x: 0, y: 0, width: 0, height: 0 }
  #visible = false

  constructor(
    window: BrowserWindow,
    private readonly onUpdate: () => void,
    options: BrowserHostOptions = {}
  ) {
    this.#window = window
    const userDataDir = options.userDataDir ?? app.getPath('userData')
    this.#history = new BrowserHistoryStore(join(userDataDir, 'browser', 'history.json'))
    this.#screenshotDir = join(userDataDir, 'browser', 'screenshots')
    this.#downloads = new BrowserDownloads(
      join(userDataDir, 'browser', 'downloads'),
      (downloads) => {
        if (this.#window.isDestroyed()) return
        this.#window.webContents.send(BROWSER_IPC.downloadsUpdated, downloads)
      }
    )

    const browserSession = electronSession.fromPartition(PARTITION)
    browserSession.setPermissionRequestHandler((_contents, _permission, callback) => {
      callback(false)
    })
    browserSession.setPermissionCheckHandler(() => false)
    this.#downloads.attach(browserSession)
  }

  createTab(url?: string): BrowserTab {
    const id = randomUUID()
    const view = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        webviewTag: false
      }
    })

    view.setBackgroundColor(
      nativeTheme.shouldUseDarkColors ? BROWSER_BACKGROUND.dark : BROWSER_BACKGROUND.light
    )
    const contents = view.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event, target) => {
      if (!isWebUrl(target)) event.preventDefault()
    })
    contents.on('will-redirect', (event, target) => {
      if (!isWebUrl(target)) event.preventDefault()
    })
    contents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })
    contents.on('did-navigate', (_event, target) => {
      this.#recordVisit(contents, target)
      this.onUpdate()
    })
    contents.on('did-navigate-in-page', (_event, target, isMainFrame) => {
      if (isMainFrame) this.#recordVisit(contents, target)
      this.onUpdate()
    })
    contents.on('did-finish-load', () => {
      this.#recordVisit(contents, contents.getURL())
      this.onUpdate()
    })
    contents.on('page-title-updated', () => {
      this.#recordVisit(contents, contents.getURL())
      this.onUpdate()
    })
    contents.on('did-start-loading', () => this.onUpdate())
    contents.on('did-stop-loading', () => this.onUpdate())

    this.#tabs.set(id, { id, view, bounds: this.#bounds, visible: false })
    this.#window.contentView.addChildView(view)
    this.#activeId = id
    view.setBounds(this.#bounds)
    view.setVisible(false)

    if (url && isWebUrl(url)) void contents.loadURL(url)
    this.onUpdate()
    return this.#tab(id)
  }

  closeTab(id: string): void {
    const tab = this.#tabs.get(id)
    if (!tab) return

    this.#window.contentView.removeChildView(tab.view)
    tab.view.webContents.close()
    this.#tabs.delete(id)

    if (this.#activeId === id) {
      this.#activeId = this.#tabs.keys().next().value ?? null
    }
    this.onUpdate()
  }

  selectTab(id: string): void {
    if (!this.#tabs.has(id)) return
    this.#activeId = id
    this.onUpdate()
  }

  setBounds(bounds: BrowserBounds): void {
    this.#bounds = bounds
    this.#activeView()?.setBounds(bounds)
  }

  setVisible(visible: boolean): void {
    this.#visible = visible
    this.#activeView()?.setVisible(visible)
  }

  setTabBounds(id: string, bounds: BrowserBounds): void {
    const tab = this.#tabs.get(id)
    if (!tab) return
    tab.bounds = bounds
    tab.view.setBounds(bounds)
  }

  setTabVisible(id: string, visible: boolean): void {
    const tab = this.#tabs.get(id)
    if (!tab) return
    tab.visible = visible
    tab.view.setVisible(visible)
  }

  navigate(id: string, url: string): void {
    if (!isWebUrl(url)) throw new Error('browser only allows http(s) URLs')
    void this.#contents(id).loadURL(url)
  }

  back(id: string): void {
    const history = this.#contents(id).navigationHistory
    if (history.canGoBack()) history.goBack()
  }

  forward(id: string): void {
    const history = this.#contents(id).navigationHistory
    if (history.canGoForward()) history.goForward()
  }

  reload(id: string): void {
    this.#contents(id).reload()
  }

  listHistory(limit = 200): Promise<BrowserHistoryEntry[]> {
    return this.#history.list(
      DEFAULT_BROWSER_PROFILE,
      Number.isFinite(limit) ? Math.floor(limit) : 200
    )
  }

  clearHistory(): Promise<void> {
    return this.#history.clear(DEFAULT_BROWSER_PROFILE)
  }

  listDownloads(): BrowserDownload[] {
    return this.#downloads.list()
  }

  clearDownloads(): void {
    this.#downloads.clear()
  }

  openDownload(id: string): Promise<void> {
    return this.#downloads.open(id)
  }

  async find(
    id: string,
    text: string,
    options: BrowserFindOptions = {}
  ): Promise<BrowserFindResult> {
    const contents = this.#contents(id)
    if (!text) {
      contents.stopFindInPage('clearSelection')
      return { matches: [], activeMatch: -1 }
    }

    const matchCase = options.matchCase ?? false
    const requestId = contents.findInPage(text, {
      forward: options.forward ?? true,
      findNext: options.findNext ?? false,
      matchCase
    })

    const counts = this.#waitForFind(contents, requestId)
    const collected = contents
      .executeJavaScript(collectMatchesScript(text, matchCase), true)
      .then(normalizeMatches)
      .catch(() => [])

    const result = await counts
    const matches = await collected
    const activeMatch =
      result.matches > 0 && matches.length > 0
        ? Math.max(0, result.activeMatchOrdinal - 1)
        : -1
    return { matches, activeMatch }
  }

  stopFind(id: string, action: BrowserFindStopAction = 'clearSelection'): void {
    this.#contents(id).stopFindInPage(action)
  }

  getZoom(id: string): number {
    return this.#contents(id).getZoomFactor()
  }

  setZoom(id: string, factor: number): number {
    if (!Number.isFinite(factor)) throw new Error('zoom factor must be a number')
    const contents = this.#contents(id)
    contents.setZoomFactor(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, factor)))
    return contents.getZoomFactor()
  }

  async screenshot(id: string): Promise<BrowserScreenshot> {
    const image = await this.#contents(id).capturePage()
    const size = image.getSize()
    await mkdir(this.#screenshotDir, { recursive: true })

    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.png`
    const path = join(this.#screenshotDir, name)
    await writeFile(path, image.toPNG())
    return { path, width: size.width, height: size.height }
  }

  async click(id: string, selector: string): Promise<void> {
    await this.#runElementScript(id, selector, clickScript)
  }

  async fill(id: string, selector: string, text: string): Promise<void> {
    await this.#runElementScript(id, selector, (target) => fillScript(target, text))
  }

  async type(id: string, selector: string, text: string): Promise<void> {
    await this.#runElementScript(id, selector, focusScript)
    const contents = this.#contents(id)
    contents.focus()
    contents.insertText(text)
  }

  async press(id: string, key: string): Promise<void> {
    const value = key.trim()
    if (!value) throw new Error('key is required')

    const contents = this.#contents(id)
    contents.focus()
    const keyCode = KEY_CODES[value] ?? (value.length === 1 ? value.toUpperCase() : value)
    contents.sendInputEvent({ type: 'keyDown', keyCode })
    if (value.length === 1) contents.sendInputEvent({ type: 'char', keyCode: value })
    contents.sendInputEvent({ type: 'keyUp', keyCode })
  }

  async snapshot(id: string): Promise<BrowserPageSnapshot> {
    const contents = this.#contents(id)
    const raw = await contents.executeJavaScript(SNAPSHOT_SCRIPT, true)
    return {
      url: contents.getURL(),
      title: contents.getTitle() || contents.getURL(),
      elements: normalizeSnapshotElements(raw)
    }
  }

  async evaluate(id: string, script: string): Promise<BrowserEvalResult> {
    if (typeof script !== 'string' || !script.trim()) throw new Error('script is required')
    if (script.length > MAX_EVAL_LENGTH) throw new Error('script is too large')
    const value = await this.#contents(id).executeJavaScript(script, true)
    return { value: value === undefined ? null : value }
  }

  async content(id: string, source: BrowserContentSource): Promise<void> {
    if (!source || typeof source !== 'object') throw new Error('content source is required')

    const contents = this.#contents(id)
    const html = 'html' in source ? source.html : await readFile(resolve(source.file), 'utf8')

    if (typeof html !== 'string') throw new Error('content must be HTML text')
    if (Buffer.byteLength(html, 'utf8') > MAX_CONTENT_BYTES) throw new Error('content is too large')
    if (html.includes('\0')) throw new Error('content must be text')

    await contents.loadURL('about:blank')
    await contents.executeJavaScript(
      `document.open();document.write(${JSON.stringify(html)});document.close()`,
      true
    )
  }

  tabs(): BrowserTab[] {
    return [...this.#tabs.keys()].map((id) => this.#tab(id))
  }

  destroy(): void {
    for (const tab of this.#tabs.values()) {
      this.#window.contentView.removeChildView(tab.view)
      tab.view.webContents.close()
    }
    this.#tabs.clear()
    this.#activeId = null
    this.#downloads.detach()
    void this.#history.flush()
  }

  #activeView(): WebContentsView | undefined {
    return this.#activeId ? this.#tabs.get(this.#activeId)?.view : undefined
  }

  #contents(id: string): WebContents {
    const tab = this.#tabs.get(id)
    if (!tab) throw new Error(`unknown browser tab ${id}`)
    return tab.view.webContents
  }

  #recordVisit(contents: WebContents, url: string): void {
    void this.#history.record(url, contents.getTitle() || url)
  }

  async #runElementScript(
    id: string,
    selector: string,
    script: (selector: string) => string
  ): Promise<void> {
    const target = selector.trim()
    if (!target) throw new Error('selector is required')

    const handled = await this.#contents(id).executeJavaScript(script(target), true)
    if (!handled) throw new Error(`element not found: ${target}`)
  }

  #waitForFind(contents: WebContents, requestId: number): Promise<FindCounts> {
    const { promise, resolve } = Promise.withResolvers<FindCounts>()
    const handler = (_event: unknown, result: FoundInPageResultLike): void => {
      if (result.requestId !== requestId) return
      clearTimeout(timer)
      contents.off('found-in-page', handler)
      resolve({ matches: result.matches, activeMatchOrdinal: result.activeMatchOrdinal })
    }
    const timer = setTimeout(() => {
      contents.off('found-in-page', handler)
      resolve({ matches: 0, activeMatchOrdinal: 0 })
    }, FIND_TIMEOUT_MS)
    contents.on('found-in-page', handler)
    return promise
  }

  #tab(id: string): BrowserTab {
    const tab = this.#tabs.get(id)
    if (!tab) throw new Error(`unknown browser tab ${id}`)
    const contents = tab.view.webContents
    return {
      id,
      title: contents.getTitle() || 'New tab',
      url: contents.getURL(),
      loading: contents.isLoading(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      active: id === this.#activeId
    }
  }
}
