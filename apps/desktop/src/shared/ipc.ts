import type { BrowserBounds, BrowserTab } from './browser'
import type { WorkspaceEvent, WorkspaceSession } from './protocol'

export type CoreStatus = 'connecting' | 'connected' | 'unavailable'

export interface AppStatus {
  core: CoreStatus
  version: string
  error?: string
}

export type CoreEvent = WorkspaceEvent
export type SessionSummary = WorkspaceSession

export const IPC = {
  appGetStatus: 'app:get-status',
  appStatus: 'app:status',
  coreListSessions: 'core:list-sessions',
  coreEvent: 'core:event'
} as const

export interface OmpApi {
  platform: string
  app: {
    getStatus: () => Promise<AppStatus>
    onStatus: (listener: (status: AppStatus) => void) => () => void
  }
  core: {
    listSessions: () => Promise<SessionSummary[]>
    onEvent: (listener: (event: CoreEvent) => void) => () => void
  }
  browser: {
    create: (url?: string) => Promise<BrowserTab[]>
    close: (id: string) => Promise<BrowserTab[]>
    select: (id: string) => Promise<BrowserTab[]>
    setBounds: (bounds: BrowserBounds) => Promise<void>
    setVisible: (visible: boolean) => Promise<void>
    navigate: (id: string, url: string) => Promise<void>
    back: (id: string) => Promise<void>
    forward: (id: string) => Promise<void>
    reload: (id: string) => Promise<void>
    onUpdated: (listener: (tabs: BrowserTab[]) => void) => () => void
  }
}
