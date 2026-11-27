export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface UpdaterState {
  status: UpdaterStatus
  version: string
  availableVersion?: string
  percent?: number
  error?: string
}

export interface UpdaterApi {
  getStatus: () => Promise<UpdaterState>
  check: () => Promise<void>
  download: () => Promise<void>
  install: () => Promise<void>
  onStatus: (listener: (state: UpdaterState) => void) => () => void
}

export const UPDATER_IPC = {
  getStatus: 'updater:get-status',
  check: 'updater:check',
  download: 'updater:download',
  install: 'updater:install',
  status: 'updater:status'
} as const
