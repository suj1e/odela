export const UPDATER_STATUSES = [
  'disabled',
  'idle',
  'checking',
  'not-available',
  'available',
  'downloading',
  'downloaded',
  'manual-required',
  'error',
] as const
export type UpdaterStatus = (typeof UPDATER_STATUSES)[number]

export interface UpdaterState {
  status: UpdaterStatus
  /** 当前产品版本（非 Electron 版本） */
  version: string
  availableVersion?: string
  percent?: number
  releaseNotes?: string
  error?: string
  manualRequired?: boolean
}

export const DOWNLOAD_PAGE_URL = 'https://github.com/suj1e/odela-releases/releases/latest'
