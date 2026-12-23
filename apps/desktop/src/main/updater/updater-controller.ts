import type { UpdaterState, UpdaterStatus } from '@shared/updater'

export interface UpdateInfoLike {
  version?: string
  releaseNotes?: string | Array<{ version?: string; note?: string }> | null
}

export interface ProgressInfoLike {
  percent?: number
}

export interface AutoUpdaterAdapter {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  disableDifferentialDownload?: boolean
  installDirectory?: string
  on(event: 'checking-for-update', listener: () => void): unknown
  on(event: 'update-not-available', listener: (info?: UpdateInfoLike) => void): unknown
  on(event: 'update-available', listener: (info: UpdateInfoLike) => void): unknown
  on(event: 'download-progress', listener: (progress: ProgressInfoLike) => void): unknown
  on(event: 'update-downloaded', listener: (info?: UpdateInfoLike) => void): unknown
  on(event: 'error', listener: (error: unknown) => void): unknown
  checkForUpdates(): Promise<unknown> | unknown
  downloadUpdate(): Promise<unknown> | unknown
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
}

export interface UpdaterControllerOptions {
  enabled: boolean
  currentVersion: string
  manualRequired: boolean
  autoCheckUpdates: boolean
  delayMs?: number
  intervalMs?: number
  now?: () => number
  log?: (line: string) => void
  onState?: (state: UpdaterState) => void
  onBeforeInstall?: () => void
}

const DEFAULT_DELAY_MS = 5_000
const INTERVAL_MS = 6 * 60 * 60 * 1000
const PROGRESS_THROTTLE_MS = 200

export function mapUpdaterError(error: unknown): string {
  const raw =
    error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  if (/ERR_INTERNET_DISCONNECTED|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::|network|offline/i.test(raw)) {
    return '网络不可用，无法检查更新，请检查网络后重试'
  }
  if (/404|not found/i.test(raw)) return '未找到更新信息，请稍后重试'
  if (/sha512|checksum|signature|verif/i.test(raw)) return '更新包校验失败，请重试'
  if (/download/i.test(raw)) return '下载更新失败，请重试'
  return '更新失败，请稍后重试'
}

function releaseNotesText(info?: UpdateInfoLike): string | undefined {
  if (!info?.releaseNotes) return undefined
  if (typeof info.releaseNotes === 'string') return info.releaseNotes.slice(0, 4000)
  if (Array.isArray(info.releaseNotes)) {
    const text = info.releaseNotes
      .map((entry) => entry.note ?? '')
      .filter(Boolean)
      .join('\n')
    return text ? text.slice(0, 4000) : undefined
  }
  return undefined
}

/** 自动更新状态机（ADR-0026）；不依赖 Electron，可注入 fake adapter 单测。 */
export class UpdaterController {
  private state: UpdaterState
  private adapter: AutoUpdaterAdapter | null = null
  private delayTimer: ReturnType<typeof setTimeout> | null = null
  private intervalTimer: ReturnType<typeof setInterval> | null = null
  private autoCheckEnabled: boolean
  private lastProgressAt = 0
  private readonly now: () => number

  constructor(private readonly options: UpdaterControllerOptions) {
    this.now = options.now ?? (() => Date.now())
    this.autoCheckEnabled = options.autoCheckUpdates
    this.state = options.enabled
      ? {
          status: 'idle',
          version: options.currentVersion,
          ...(options.manualRequired ? { manualRequired: true } : {}),
        }
      : { status: 'disabled', version: options.currentVersion }
    if (options.enabled) this.attach(options.enabled ? this.createAdapter() : null)
  }

  /** 注入 adapter（生产由 electron-updater 适配器传入；测试可覆盖）。 */
  setAdapter(adapter: AutoUpdaterAdapter): void {
    if (!this.options.enabled) return
    this.attach(adapter)
  }

  private createAdapter(): AutoUpdaterAdapter | null {
    return (this.options as UpdaterControllerOptions & { adapter?: AutoUpdaterAdapter }).adapter ?? null
  }

  private attach(adapter: AutoUpdaterAdapter | null): void {
    if (!adapter) return
    this.adapter = adapter
    adapter.autoDownload = !this.options.manualRequired
    adapter.autoInstallOnAppQuit = false
    if ('disableDifferentialDownload' in adapter) adapter.disableDifferentialDownload = true
    adapter.on('checking-for-update', () => this.setState({ status: 'checking' }))
    adapter.on('update-not-available', () => this.setState({ status: 'not-available' }))
    adapter.on('update-available', (info) => this.onAvailable(info))
    adapter.on('download-progress', (progress) => this.onProgress(progress))
    adapter.on('update-downloaded', (info) => this.onDownloaded(info))
    adapter.on('error', (error) => {
      this.options.log?.(`error: ${mapUpdaterError(error)}`)
      this.setState({ status: 'error', error: mapUpdaterError(error) })
    })
  }

  private onAvailable(info: UpdateInfoLike): void {
    const availableVersion = info.version
    if (!availableVersion) return
    const releaseNotes = releaseNotesText(info)
    if (this.options.manualRequired) {
      this.setState({
        status: 'manual-required',
        availableVersion,
        manualRequired: true,
        ...(releaseNotes ? { releaseNotes } : {}),
      })
      return
    }
    this.setState({
      status: 'available',
      availableVersion,
      ...(releaseNotes ? { releaseNotes } : {}),
    })
  }

  private onProgress(progress: ProgressInfoLike): void {
    const percent = Math.max(0, Math.min(100, Number(progress.percent ?? 0)))
    const now = this.now()
    if (this.state.status !== 'downloading' || now - this.lastProgressAt >= PROGRESS_THROTTLE_MS || percent >= 100) {
      this.lastProgressAt = now
      this.setState({ status: 'downloading', percent: Math.round(percent) })
    }
  }

  private onDownloaded(info?: UpdateInfoLike): void {
    const availableVersion = info?.version ?? this.state.availableVersion
    this.setState({
      status: 'downloaded',
      percent: 100,
      ...(availableVersion ? { availableVersion } : {}),
      ...(releaseNotesText(info) ? { releaseNotes: releaseNotesText(info) } : {}),
    })
  }

  private setState(patch: Partial<UpdaterState> & { status: UpdaterStatus }): void {
    const next: UpdaterState = {
      ...this.state,
      version: this.options.currentVersion,
      ...patch,
    }
    if (next.status === 'checking' || next.status === 'available' || next.status === 'downloading') {
      delete next.error
    }
    this.state = next
    this.options.onState?.(this.getState())
  }

  getState(): UpdaterState {
    return { ...this.state }
  }

  start(autoCheckUpdates: boolean): void {
    this.autoCheckEnabled = autoCheckUpdates
    if (!this.options.enabled || !this.adapter) return
    this.clearTimers()
    if (!autoCheckUpdates) return
    const delay = this.options.delayMs ?? DEFAULT_DELAY_MS
    this.delayTimer = setTimeout(() => {
      this.delayTimer = null
      if (this.autoCheckEnabled) void this.check()
      this.startInterval()
    }, delay)
  }

  setAutoCheck(enabled: boolean): void {
    this.autoCheckEnabled = enabled
    if (!enabled) {
      this.clearTimers()
      return
    }
    if (!this.delayTimer && !this.intervalTimer && this.options.enabled && this.adapter) {
      const delay = this.options.delayMs ?? DEFAULT_DELAY_MS
      this.delayTimer = setTimeout(() => {
        this.delayTimer = null
        if (this.autoCheckEnabled) void this.check()
        this.startInterval()
      }, delay)
    }
  }

  private startInterval(): void {
    if (!this.autoCheckEnabled || !this.options.enabled || !this.adapter) return
    if (this.intervalTimer) clearInterval(this.intervalTimer)
    this.intervalTimer = setInterval(
      () => {
        if (!this.autoCheckEnabled) return
        const status = this.state.status
        if (status === 'checking' || status === 'downloading' || status === 'downloaded') return
        void this.check()
      },
      this.options.intervalMs ?? INTERVAL_MS,
    )
  }

  private clearTimers(): void {
    if (this.delayTimer) clearTimeout(this.delayTimer)
    if (this.intervalTimer) clearInterval(this.intervalTimer)
    this.delayTimer = null
    this.intervalTimer = null
  }

  async check(): Promise<UpdaterState> {
    if (!this.options.enabled || !this.adapter) return this.getState()
    if (this.state.status === 'checking' || this.state.status === 'downloading') return this.getState()
    this.setState({ status: 'checking', error: undefined })
    try {
      await this.adapter.checkForUpdates()
    } catch (error) {
      this.setState({ status: 'error', error: mapUpdaterError(error) })
    }
    return this.getState()
  }

  async download(): Promise<UpdaterState> {
    if (!this.options.enabled || !this.adapter) return this.getState()
    if (this.state.status === 'manual-required' || this.state.status === 'downloaded') return this.getState()
    if (this.state.status !== 'available' && this.state.status !== 'downloading') {
      return this.check()
    }
    if (this.state.status === 'downloading') return this.getState()
    this.setState({ status: 'downloading', percent: 0 })
    try {
      await this.adapter.downloadUpdate()
    } catch (error) {
      this.setState({ status: 'error', error: mapUpdaterError(error) })
    }
    return this.getState()
  }

  async install(): Promise<void> {
    if (!this.options.enabled || !this.adapter) {
      throw new Error('当前环境不支持自动安装更新')
    }
    if (this.state.status !== 'downloaded') {
      throw new Error('更新尚未下载完成')
    }
    this.options.onBeforeInstall?.()
    this.clearTimers()
    try {
      this.adapter.quitAndInstall(true, true)
    } catch (error) {
      if (this.state.status === 'downloaded' && this.options.manualRequired) {
        this.setState({ status: 'manual-required', error: mapUpdaterError(error), manualRequired: true })
        throw error
      }
      this.setState({ status: 'error', error: mapUpdaterError(error) })
      throw error
    }
  }

  dispose(): void {
    this.clearTimers()
  }
}
