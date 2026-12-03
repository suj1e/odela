import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import { mainT } from '../i18n'
import type { UpdaterState } from '../../shared/updater'

const AUTO_CHECK_INTERVAL_MS = 30 * 60 * 1000

export class UpdaterService {
  #state: UpdaterState = { status: 'idle', version: app.getVersion() }
  #timer: ReturnType<typeof setInterval> | null = null
  #checking = false
  readonly #onStatus: (state: UpdaterState) => void

  constructor(onStatus: (state: UpdaterState) => void) {
    this.#onStatus = onStatus
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false

    autoUpdater.on('checking-for-update', () => this.#set({ status: 'checking' }))
    autoUpdater.on('update-available', (info) =>
      this.#set({ status: 'available', availableVersion: info.version })
    )
    autoUpdater.on('update-not-available', () => this.#set({ status: 'not-available' }))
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
    try {
      await autoUpdater.downloadUpdate()
    } catch (error) {
      this.#set({ status: 'error', error: error instanceof Error ? error.message : mainT('updater.downloadFailed') })
    }
  }

  install(): void {
    autoUpdater.quitAndInstall(true, true)
  }

  #set(patch: Partial<UpdaterState>): void {
    this.#state = { ...this.#state, ...patch, version: app.getVersion() }
    this.#onStatus(this.#state)
  }
}
