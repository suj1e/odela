import { app } from 'electron'
import { copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ControlPane, ControlStatusResult } from '../../shared/protocol'
import type { BrowserTab } from '../../shared/browser'
import { isWebUrl } from '../../shared/browser'
import type { BrowserHost } from '../browser/host'
import type { CoreService } from '../core/service'
import type { FilesService } from '../files/service'
import type { PaneTarget } from '../../shared/pane'
import type { ControlHandlers } from './server'
import { ControlError } from './server'

const PANES: ControlPane[] = [
  { id: 'chat', kind: 'chat', title: 'Chat', focused: true, visible: true },
  { id: 'browser', kind: 'browser', title: 'Browser', focused: false, visible: false },
  { id: 'files', kind: 'files', title: 'Files', focused: false, visible: false },
  { id: 'terminal', kind: 'terminal', title: 'Terminal', focused: false, visible: false },
  { id: 'subagents', kind: 'subagents', title: 'Subagents', focused: false, visible: false }
]

const PANE_NAMES: Record<string, PaneTarget> = {
  chat: 'chat',
  browser: 'browser',
  files: 'files',
  terminal: 'terminal'
}

export interface ControlDeps {
  getBrowser: () => BrowserHost | null
  getCore: () => CoreService | null
  files: FilesService
  openPane: (pane: PaneTarget, path?: string) => void
  closePane: (pane: PaneTarget) => void
}

export class DesktopControl implements ControlHandlers {
  readonly #deps: ControlDeps

  constructor(deps: ControlDeps) {
    this.#deps = deps
  }

  async dispatch(command: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    switch (command) {
      case 'status':
        return this.#status()
      case 'pane.list':
        return { panes: PANES }
      case 'pane.open':
      case 'pane.focus': {
        const pane = this.#paneName(args.name)
        this.#deps.openPane(pane)
        return { pane: PANES.find((entry) => entry.kind === pane) ?? PANES[0] }
      }
      case 'pane.close': {
        const pane = this.#paneName(args.name)
        if (pane === 'chat') throw new ControlError('conflict', 'chat pane cannot be closed')
        this.#deps.closePane(pane)
        return {}
      }
    }

    if (command.startsWith('browser.')) return this.#browser(command, args)
    if (command === 'files.open' || command === 'files.reveal') {
      this.#deps.openPane('files', typeof args.path === 'string' ? args.path : undefined)
      return {}
    }

    throw new ControlError('unsupported', `unsupported command ${command}`)
  }

  async #status(): Promise<ControlStatusResult> {
    const sessions = await this.#deps.getCore()?.listSessions().catch(() => []) ?? []
    return {
      app: { running: true, version: app.getVersion() },
      panes: PANES,
      sessions: sessions.map((session) => ({
        id: session.id,
        harnessId: session.harnessId,
        ...(session.title ? { title: session.title } : {}),
        status: session.status
      }))
    }
  }

  async #browser(command: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const browser = this.#deps.getBrowser()
    if (!browser) throw new ControlError('unsupported', 'browser pane is not available')

    switch (command) {
      case 'browser.open': {
        const url = this.#webUrl(args.url)
        const tab = browser.createTab(url)
        this.#deps.openPane('browser')
        return { tab: controlTab(tab) }
      }
      case 'browser.tabs.list':
        return { tabs: browser.tabs().map(controlTab) }
      case 'browser.tabs.new': {
        const raw = typeof args.url === 'string' ? args.url : undefined
        const url = raw ? this.#webUrl(raw) : undefined
        const tab = browser.createTab(url)
        this.#deps.openPane('browser')
        return { tab: controlTab(tab) }
      }
      case 'browser.tabs.close': {
        browser.closeTab(this.#requiredString(args.tabId, 'tabId'))
        return {}
      }
      case 'browser.tabs.select': {
        const id = this.#requiredString(args.tabId, 'tabId')
        browser.selectTab(id)
        this.#deps.openPane('browser')
        return { tab: controlTab(this.#activeTab(browser)) }
      }
      case 'browser.navigate': {
        const id = this.#tabId(browser, args)
        browser.navigate(id, this.#webUrl(args.url))
        this.#deps.openPane('browser')
        return { tab: controlTab(this.#activeTab(browser)) }
      }
      case 'browser.back': {
        browser.back(this.#tabId(browser, args))
        return { tab: controlTab(this.#activeTab(browser)) }
      }
      case 'browser.forward': {
        browser.forward(this.#tabId(browser, args))
        return { tab: controlTab(this.#activeTab(browser)) }
      }
      case 'browser.reload': {
        browser.reload(this.#tabId(browser, args))
        return { tab: controlTab(this.#activeTab(browser)) }
      }
      case 'browser.history.list': {
        const limit = typeof args.limit === 'number' ? args.limit : undefined
        return { entries: await browser.listHistory(limit) }
      }
      case 'browser.history.clear':
        await browser.clearHistory()
        return {}
      case 'browser.find': {
        const result = await browser.find(
          this.#tabId(browser, args),
          this.#requiredString(args.text, 'text'),
          { forward: args.forward !== false }
        )
        this.#deps.openPane('browser')
        return { matches: result.matches, activeMatch: result.activeMatch }
      }
      case 'browser.zoom': {
        const percent = typeof args.percent === 'number' ? args.percent : Number(args.percent)
        if (!Number.isFinite(percent) || percent <= 0) {
          throw new ControlError('invalid_argument', 'percent must be a positive integer', 3)
        }
        const factor = browser.setZoom(this.#tabId(browser, args), percent / 100)
        this.#deps.openPane('browser')
        return { percent: Math.round(factor * 100) }
      }
      case 'browser.click':
        await browser.click(
          this.#tabId(browser, args),
          this.#requiredString(args.selector, 'selector')
        )
        return {}
      case 'browser.fill':
        await browser.fill(
          this.#tabId(browser, args),
          this.#requiredString(args.selector, 'selector'),
          this.#requiredString(args.text, 'text')
        )
        return {}
      case 'browser.type':
        await browser.type(
          this.#tabId(browser, args),
          this.#requiredString(args.selector, 'selector'),
          this.#requiredString(args.text, 'text')
        )
        return {}
      case 'browser.press':
        await browser.press(
          this.#tabId(browser, args),
          this.#requiredString(args.key, 'key')
        )
        return {}
      case 'browser.snapshot':
        return { ...(await browser.snapshot(this.#tabId(browser, args))) }
      case 'browser.screenshot': {
        const shot = await browser.screenshot(this.#tabId(browser, args))
        const output = typeof args.output === 'string' && args.output ? resolve(args.output) : null
        if (output) await copyFile(shot.path, output)
        return { path: output ?? shot.path, width: shot.width, height: shot.height }
      }
      case 'browser.eval':
        return { ...(await browser.evaluate(this.#tabId(browser, args), this.#requiredString(args.script, 'script'))) }
      case 'browser.content': {
        const id = this.#tabId(browser, args)
        if (typeof args.html === 'string') {
          await browser.content(id, { html: args.html })
        } else if (typeof args.file === 'string') {
          await browser.content(id, { file: args.file })
        } else {
          throw new ControlError('invalid_argument', 'browser content needs html or file', 3)
        }
        return {}
      }
      default:
        throw new ControlError('unsupported', `unsupported command ${command}`)
    }
  }

  #activeTab(browser: BrowserHost): BrowserTab {
    const tab = browser.tabs().find((candidate) => candidate.active)
    if (!tab) throw new ControlError('not_found', 'no active browser tab')
    return tab
  }

  #tabId(browser: BrowserHost, args: Record<string, unknown>): string {
    if (typeof args.tabId === 'string' && args.tabId) return args.tabId
    return this.#activeTab(browser).id
  }

  #webUrl(value: unknown): string {
    const url = this.#requiredString(value, 'url')
    if (!isWebUrl(url)) throw new ControlError('invalid_argument', 'url must be http(s)', 3)
    return url
  }

  #paneName(value: unknown): PaneTarget {
    if (typeof value !== 'string' || !PANE_NAMES[value]) {
      throw new ControlError('invalid_argument', 'pane name must be chat, browser, files or terminal', 3)
    }
    return PANE_NAMES[value]
  }

  #requiredString(value: unknown, name: string): string {
    if (typeof value !== 'string' || !value) {
      throw new ControlError('invalid_argument', `${name} is required`, 3)
    }
    return value
  }
}

function controlTab(tab: {
  id: string
  title: string
  url: string
  loading: boolean
  active: boolean
}): Record<string, unknown> {
  return {
    id: tab.id,
    title: tab.title,
    url: tab.url,
    active: tab.active,
    loading: tab.loading
  }
}
