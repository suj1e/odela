import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdaterState } from '../../shared/updater'

export class UpdaterService {
  #state: UpdaterState = { status: 'idle', version: app.getVersion() }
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

  async check(): Promise<void> {
    if (!app.isPackaged) {
      this.#set({ status: 'error', error: '开发模式不检查更新；请使用安装包验证' })
      return
    }
    try {
      await autoUpdater.checkForUpdates()
    } catch (error) {
      this.#set({ status: 'error', error: error instanceof Error ? error.message : '检查更新失败' })
    }
  }

  async download(): Promise<void> {
    try {
      await autoUpdater.downloadUpdate()
    } catch (error) {
      this.#set({ status: 'error', error: error instanceof Error ? error.message : '下载更新失败' })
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
