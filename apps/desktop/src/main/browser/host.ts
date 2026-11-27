import { randomUUID } from 'node:crypto'
import type { BrowserWindow } from 'electron'
import { WebContentsView } from 'electron'
import type { BrowserBounds, BrowserTab } from '../../shared/browser'

const PARTITION = 'persist:odela-browser'
const BORDER_RADIUS = 10

interface TabState {
  id: string
  view: WebContentsView
}

function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export class BrowserHost {
  readonly #window: BrowserWindow
  readonly #tabs = new Map<string, TabState>()
  #activeId: string | null = null
  #bounds: BrowserBounds = { x: 0, y: 0, width: 0, height: 0 }
  #visible = false

  constructor(window: BrowserWindow, private readonly onUpdate: () => void) {
    this.#window = window
  }

  createTab(url?: string): BrowserTab {
    const id = randomUUID()
    const view = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true
      }
    })

    view.setBackgroundColor('#0d0d0f')
    view.setBorderRadius(BORDER_RADIUS)
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    view.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => {
      callback(false)
    })
    view.webContents.on('will-navigate', (event, target) => {
      if (!isWebUrl(target)) event.preventDefault()
    })
    view.webContents.on('page-title-updated', () => this.onUpdate())
    view.webContents.on('did-navigate', () => this.onUpdate())
    view.webContents.on('did-start-loading', () => this.onUpdate())
    view.webContents.on('did-stop-loading', () => this.onUpdate())

    this.#tabs.set(id, { id, view })
    this.#window.contentView.addChildView(view)
    this.#activeId = id
    view.setBounds(this.#bounds)
    view.setVisible(this.#visible)

    if (url && isWebUrl(url)) void view.webContents.loadURL(url)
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
      this.#applyActive()
    }
    this.onUpdate()
  }

  selectTab(id: string): void {
    if (!this.#tabs.has(id)) return
    this.#activeId = id
    this.#applyActive()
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

  navigate(id: string, url: string): void {
    if (!isWebUrl(url)) throw new Error('browser only allows http(s) URLs')
    void this.#tabs.get(id)?.view.webContents.loadURL(url)
  }

  back(id: string): void {
    const history = this.#tabs.get(id)?.view.webContents.navigationHistory
    if (history?.canGoBack()) history.goBack()
  }

  forward(id: string): void {
    const history = this.#tabs.get(id)?.view.webContents.navigationHistory
    if (history?.canGoForward()) history.goForward()
  }

  reload(id: string): void {
    this.#tabs.get(id)?.view.webContents.reload()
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
  }

  #activeView(): WebContentsView | undefined {
    return this.#activeId ? this.#tabs.get(this.#activeId)?.view : undefined
  }

  #applyActive(): void {
    for (const [id, tab] of this.#tabs) {
      const active = id === this.#activeId
      tab.view.setBounds(this.#bounds)
      tab.view.setVisible(active && this.#visible)
    }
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
