export type PaneTarget = 'chat' | 'browser' | 'files' | 'terminal'

export interface PaneOpenEvent {
  pane: PaneTarget
  path?: string
}

export interface PaneApi {
  onOpen: (listener: (event: PaneOpenEvent) => void) => () => void
  onClose: (listener: (event: PaneCloseEvent) => void) => () => void
}

export interface PaneCloseEvent {
  pane: PaneTarget
}

export const PANE_IPC = {
  open: 'pane:open',
  close: 'pane:close'
} as const
