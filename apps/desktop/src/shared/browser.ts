export interface BrowserBounds {
  x: number
  y: number
  width: number
  height: number
}

export function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Turns bare user input such as `example.com` into an https URL. */
export function normalizeInputUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  if (isWebUrl(trimmed)) return trimmed

  const scheme = /^[a-z][a-z0-9+.-]*:/i.exec(trimmed)
  if (scheme) {
    const rest = trimmed.slice(scheme[0].length)
    // `localhost:5173` and `example.com:8080/x` are host:port, not schemes.
    const isPort = /^\d+([/?#]|$)/.test(rest)
    if (!isPort) return null
  }

  const candidate = `https://${trimmed}`
  return isWebUrl(candidate) ? candidate : null
}

export interface BrowserTab {
  id: string
  title: string
  url: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  active: boolean
}

export interface BrowserHistoryEntry {
  url: string
  title: string
  visitedAt: string
}

export type BrowserDownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted'

export interface BrowserDownload {
  id: string
  filename: string
  url: string
  /** Absolute path inside the app-managed download directory. */
  path: string
  state: BrowserDownloadState
  receivedBytes: number
  totalBytes: number
  startedAt: number
  completedAt?: number
}

export interface BrowserFindOptions {
  forward?: boolean
  findNext?: boolean
  matchCase?: boolean
}

export interface BrowserFindResult {
  matches: string[]
  /** 0-based index into `matches`, or -1 when nothing matched. */
  activeMatch: number
}

export type BrowserFindStopAction = 'clearSelection' | 'keepSelection' | 'activateSelection'

export interface BrowserScreenshot {
  path: string
  width: number
  height: number
}

export interface BrowserInteractiveElement {
  ref: string
  role: string
  name: string
  tag: string
  value?: string
}

export interface BrowserPageSnapshot {
  url: string
  title: string
  elements: BrowserInteractiveElement[]
}

export interface BrowserEvalResult {
  value: unknown
}

export type BrowserContentSource = { html: string } | { file: string }

export interface BrowserApi {
  create: (url?: string) => Promise<BrowserTab[]>
  close: (id: string) => Promise<BrowserTab[]>
  select: (id: string) => Promise<BrowserTab[]>
  setBounds: (bounds: BrowserBounds) => Promise<void>
  setVisible: (visible: boolean) => Promise<void>
  setTabBounds: (id: string, bounds: BrowserBounds) => Promise<void>
  setTabVisible: (id: string, visible: boolean) => Promise<void>
  navigate: (id: string, url: string) => Promise<void>
  back: (id: string) => Promise<void>
  forward: (id: string) => Promise<void>
  reload: (id: string) => Promise<void>
  history: (limit?: number) => Promise<BrowserHistoryEntry[]>
  clearHistory: () => Promise<void>
  downloads: () => Promise<BrowserDownload[]>
  clearDownloads: () => Promise<void>
  openDownload: (id: string) => Promise<void>
  find: (id: string, text: string, options?: BrowserFindOptions) => Promise<BrowserFindResult>
  stopFind: (id: string, action?: BrowserFindStopAction) => Promise<void>
  getZoom: (id: string) => Promise<number>
  setZoom: (id: string, factor: number) => Promise<number>
  screenshot: (id: string) => Promise<BrowserScreenshot>
  click: (id: string, selector: string) => Promise<void>
  fill: (id: string, selector: string, text: string) => Promise<void>
  type: (id: string, selector: string, text: string) => Promise<void>
  press: (id: string, key: string) => Promise<void>
  snapshot: (id: string) => Promise<BrowserPageSnapshot>
  evaluate: (id: string, script: string) => Promise<BrowserEvalResult>
  content: (id: string, source: BrowserContentSource) => Promise<void>
  onUpdated: (listener: (tabs: BrowserTab[]) => void) => () => void
  onDownloads: (listener: (downloads: BrowserDownload[]) => void) => () => void
}

export const BROWSER_IPC = {
  create: 'browser:create',
  close: 'browser:close',
  select: 'browser:select',
  bounds: 'browser:bounds',
  visible: 'browser:visible',
  tabBounds: 'browser:tab-bounds',
  tabVisible: 'browser:tab-visible',
  navigate: 'browser:navigate',
  back: 'browser:back',
  forward: 'browser:forward',
  reload: 'browser:reload',
  history: 'browser:history',
  clearHistory: 'browser:history-clear',
  downloads: 'browser:downloads',
  clearDownloads: 'browser:downloads-clear',
  openDownload: 'browser:downloads-open',
  downloadsUpdated: 'browser:downloads-updated',
  find: 'browser:find',
  stopFind: 'browser:find-stop',
  getZoom: 'browser:zoom',
  setZoom: 'browser:zoom-set',
  screenshot: 'browser:screenshot',
  click: 'browser:page-click',
  fill: 'browser:page-fill',
  type: 'browser:page-type',
  press: 'browser:page-press',
  snapshot: 'browser:page-snapshot',
  evaluate: 'browser:page-eval',
  content: 'browser:page-content',
  updated: 'browser:updated'
} as const
