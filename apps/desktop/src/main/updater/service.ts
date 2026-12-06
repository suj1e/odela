import { spawnSync } from 'node:child_process'
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import { mainT } from '../i18n'
import type { UpdaterState } from '../../shared/updater'

const AUTO_CHECK_INTERVAL_MS = 30 * 60 * 1000

type ReleaseNotes = string | Array<{ version: string; note: string | null }> | null | undefined

/** electron-updater returns either a string or per-version note list. */
function normalizeReleaseNotes(notes: ReleaseNotes): string | undefined {
  if (!notes) return undefined
  if (typeof notes === 'string') return notes.trim() || undefined
  const merged = notes
    .map((entry) => (entry.note ?? '').trim())
    .filter((note) => note.length > 0)
    .join('\n\n')
  return merged || undefined
}

/**
 * Squirrel.Mac validates an update against the running bundle's designated
 * requirement. An ad-hoc signature pins that requirement to the current
 * cdhash, so no later build can ever satisfy it. Only Developer ID builds can
 * use in-app installation; ad-hoc builds must send users to the download page.
 */
function canInstallUpdates(): boolean {
  if (process.platform !== 'darwin') return true
  const result = spawnSync(
    '/usr/bin/codesign',
    ['-dv', '--verbose=4', app.getPath('exe')],
    { encoding: 'utf8' }
  )
  return /Authority=Developer ID Application/.test(`${result.stdout ?? ''}${result.stderr ?? ''}`)
}

export class UpdaterService {
  #state: UpdaterState
  #timer: ReturnType<typeof setInterval> | null = null
  #checking = false
  readonly #manualUpdates: boolean
  readonly #onStatus: (state: UpdaterState) => void

  constructor(onStatus: (state: UpdaterState) => void) {
    this.#onStatus = onStatus
    this.#manualUpdates = !canInstallUpdates()
    this.#state = {
      status: 'idle',
      version: app.getVersion(),
      manual: this.#manualUpdates
    }
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false

    autoUpdater.on('checking-for-update', () => this.#set({ status: 'checking' }))
    autoUpdater.on('update-available', (info) =>
      this.#set({
        status: 'available',
        availableVersion: info.version,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes)
      })
    )
    autoUpdater.on('update-not-available', () =>
      this.#set({ status: 'not-available', availableVersion: undefined, releaseNotes: undefined })
    )
    autoUpdater.on('download-progress', (progress) =>
      this.#set({ status: 'downloading', percent: progress.percent })
    )
    autoUpdater.on('update-downloaded', (info) =>
      this.#set({ status: 'downloaded', availableVersion: info.version })
    )
    autoUpdater.on('error', (error) => this.#set({ status: 'error', error: error.message }))
  }

  getStatus(): UpdaterState {
    return this.#state
  }

  start(): void {
    if (!app.isPackaged || this.#timer) return
    void this.check()
    this.#timer = setInterval(() => void this.check(), AUTO_CHECK_INTERVAL_MS)
  }

  close(): void {
    if (this.#timer) clearInterval(this.#timer)
    this.#timer = null
  }

  async check(): Promise<void> {
    if (!app.isPackaged) {
      this.#set({ status: 'error', error: mainT('updater.devMode') })
      return
    }
    if (this.#checking || this.#state.status === 'downloading' || this.#state.status === 'downloaded') return
    this.#checking = true
    try {
      await autoUpdater.checkForUpdates()
    } catch (error) {
      this.#set({ status: 'error', error: error instanceof Error ? error.message : mainT('updater.checkFailed') })
    } finally {
      this.#checking = false
    }
  }

  async download(): Promise<void> {
    if (this.#manualUpdates) return
    try {
      await autoUpdater.downloadUpdate()
    } catch (error) {
      this.#set({ status: 'error', error: error instanceof Error ? error.message : mainT('updater.downloadFailed') })
    }
  }

  install(): void {
    if (this.#manualUpdates) return
    autoUpdater.quitAndInstall(true, true)
  }

  #set(patch: Partial<UpdaterState>): void {
    this.#state = {
      ...this.#state,
      ...patch,
      version: app.getVersion(),
      manual: this.#manualUpdates
    }
    this.#onStatus(this.#state)
  }
}
