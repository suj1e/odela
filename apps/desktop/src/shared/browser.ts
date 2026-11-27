export interface BrowserBounds {
  x: number
  y: number
  width: number
  height: number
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

export const BROWSER_IPC = {
  create: 'browser:create',
  close: 'browser:close',
  select: 'browser:select',
  bounds: 'browser:bounds',
  visible: 'browser:visible',
  navigate: 'browser:navigate',
  back: 'browser:back',
  forward: 'browser:forward',
  reload: 'browser:reload',
  updated: 'browser:updated'
} as const
