export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface ChangelogEntry {
  version: string
  date: string
  notes: string[]
}

export interface UpdaterState {
  status: UpdaterStatus
  version: string
  availableVersion?: string
  percent?: number
  error?: string
  /** Release notes for the available update, normalized to a single string. */
  releaseNotes?: string
  /** macOS ad-hoc builds cannot pass Squirrel's signature check; send users to the download page. */
  manual?: boolean
}

export interface UpdaterApi {
  getStatus: () => Promise<UpdaterState>
  getChangelog: () => Promise<ChangelogEntry[]>
  check: () => Promise<void>
  download: () => Promise<void>
  install: () => Promise<void>
  onStatus: (listener: (state: UpdaterState) => void) => () => void
}

export const UPDATER_IPC = {
  getStatus: 'updater:get-status',
  changelog: 'updater:changelog',
  check: 'updater:check',
  download: 'updater:download',
  install: 'updater:install',
  status: 'updater:status'
} as const
