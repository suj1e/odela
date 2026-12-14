import { spawnSync } from 'node:child_process'
import { dirname } from 'node:path'
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import { mainT } from '../i18n'
import type { UpdaterState } from '../../shared/updater'
import { logUpdater, updaterLogger } from './log'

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
  #timer: NodeJS.Timeout | null = null
  #checking = false
  #downloading = false
  #installing = false
  readonly #manualUpdates: boolean
  readonly #onStatus: (state: UpdaterState) => void
  readonly #stopServices: () => Promise<void>
  readonly #prepareForInstall: () => void

  constructor(
    onStatus: (state: UpdaterState) => void,
    stopServices: () => Promise<void>,
    prepareForInstall: () => void = () => {}
  ) {
    this.#onStatus = onStatus
    this.#stopServices = stopServices
    this.#prepareForInstall = prepareForInstall
    this.#manualUpdates = !canInstallUpdates()
    this.#state = {
      status: 'idle',
      version: app.getVersion(),
      manual: this.#manualUpdates
    }
    autoUpdater.logger = updaterLogger
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    // Differential downloads can reach ~100% and then fall back to a full
    // download, restarting the progress bar. One full download is predictable.
    autoUpdater.disableDifferentialDownload = true
    if (process.platform === 'win32') {
      // A custom install directory (for example D:\opt\odela) is not always
      // recorded as InstallLocation. Pass it explicitly so the silent updater
      // replaces that installation instead of falling back to a default path.
      ;(autoUpdater as typeof autoUpdater & { installDirectory?: string }).installDirectory =
        dirname(app.getPath('exe'))
    }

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
    if (this.#timer) {
      clearInterval(this.#timer)
      this.#timer = null
    }
  }

  async check(): Promise<void> {
    if (!app.isPackaged) {
      this.#set({ status: 'error', error: mainT('updater.devMode') })
      return
    }
    if (this.#checking || this.#state.status === 'downloading' || this.#state.status === 'downloaded') return
    this.#checking = true
    logUpdater('info', `checking for updates from ${app.getVersion()}`)
    try {
      await autoUpdater.checkForUpdates()
    } catch (error) {
      logUpdater('error', 'check failed', error)
      this.#set({ status: 'error', error: error instanceof Error ? error.message : mainT('updater.checkFailed') })
    } finally {
      this.#checking = false
    }
  }

  async download(): Promise<void> {
    if (this.#manualUpdates) return
    if (this.#downloading || this.#state.status === 'downloading' || this.#state.status === 'downloaded') {
      return
    }
    this.#downloading = true
    const started = Date.now()
    logUpdater('info', `download started for ${this.#state.availableVersion ?? 'unknown version'}`)
    try {
      await autoUpdater.downloadUpdate()
      logUpdater('info', `download finished in ${Date.now() - started}ms`)
    } catch (error) {
      logUpdater('error', 'download failed', error)
      this.#set({ status: 'error', error: error instanceof Error ? error.message : mainT('updater.downloadFailed') })
    } finally {
      this.#downloading = false
    }
  }

  async install(): Promise<void> {
    if (this.#manualUpdates || this.#installing) return
    this.#installing = true
    const started = Date.now()
    logUpdater('info', 'install requested; stopping core and relay')
    try {
      await this.#stopServices()
    } catch (error) {
      this.#installing = false
      logUpdater('error', 'could not stop services before install', error)
      this.#set({
        status: 'error',
        error: error instanceof Error ? error.message : mainT('updater.installFailed')
      })
      return
    }
    logUpdater('info', `services stopped in ${Date.now() - started}ms; running installer`)
    // Mark the app as quitting before electron-updater emits app.quit(). The
    // tray close handler must not veto that quit while NSIS replaces files.
    this.#prepareForInstall()
    autoUpdater.quitAndInstall(true, true)
  }

  #set(patch: Partial<UpdaterState>): void {
    const previous = this.#state
    this.#state = {
      ...previous,
      ...patch,
      version: app.getVersion(),
      manual: this.#manualUpdates
    }
    if (this.#state.status !== previous.status) {
      logUpdater('info', `status ${previous.status} -> ${this.#state.status}`)
    }
    if (this.#state.status === 'error' && this.#state.error) {
      logUpdater('error', this.#state.error)
    }
    this.#onStatus(this.#state)
  }
}
