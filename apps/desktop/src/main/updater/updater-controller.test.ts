import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpdaterState } from '@shared/updater'
import { isAutoInstallSupported } from './platform'
import {
  UpdaterController,
  mapUpdaterError,
  type AutoUpdaterAdapter,
  type ProgressInfoLike,
  type UpdateInfoLike,
} from './updater-controller'

type Listener = (value?: unknown) => void

class FakeUpdater {
  autoDownload = false
  autoInstallOnAppQuit = true
  disableDifferentialDownload = false
  installDirectory?: string
  listeners = new Map<string, Listener[]>()
  checkForUpdates = vi.fn(async () => undefined)
  downloadUpdate = vi.fn(async () => undefined)
  quitAndInstall = vi.fn()

  on(event: string, listener: Listener): this {
    const list = this.listeners.get(event) ?? []
    list.push(listener)
    this.listeners.set(event, list)
    return this
  }

  emit(event: string, value?: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(value)
  }
}

afterEach(() => {
  vi.useRealTimers()
})

function makeController(options: { enabled?: boolean; manual?: boolean; auto?: boolean } = {}) {
  vi.useFakeTimers()
  const adapter = new FakeUpdater()
  const states: UpdaterState[] = []
  const log = vi.fn()
  const onBeforeInstall = vi.fn()
  const controller = new UpdaterController({
    enabled: options.enabled ?? true,
    currentVersion: '0.1.75',
    manualRequired: options.manual ?? false,
    autoCheckUpdates: options.auto ?? true,
    delayMs: 5000,
    intervalMs: 6 * 60 * 60 * 1000,
    log,
    onState: (state) => states.push(state),
    onBeforeInstall,
  })
  controller.setAdapter(adapter as unknown as AutoUpdaterAdapter)
  return { adapter, controller, states, log, onBeforeInstall }
}

const info: UpdateInfoLike = { version: '0.1.76', releaseNotes: '修复问题' }
const progress = (percent: number): ProgressInfoLike => ({ percent })

describe('UpdaterController state machine (ADR-0026)', () => {
  it('is disabled in unpackaged/dev mode without touching adapter', () => {
    const { controller, adapter } = makeController({ enabled: false })
    expect(controller.getState()).toEqual({ status: 'disabled', version: '0.1.75' })
    controller.start(true)
    vi.advanceTimersByTime(60_000)
    expect(adapter.checkForUpdates).not.toHaveBeenCalled()
    return expect(controller.check()).resolves.toMatchObject({ status: 'disabled' })
  })

  it('configures autoDownload/autoInstallOnAppQuit/disableDifferentialDownload and transitions on events', async () => {
    const { controller, adapter } = makeController()
    expect(adapter.autoDownload).toBe(true)
    expect(adapter.autoInstallOnAppQuit).toBe(false)
    expect(adapter.disableDifferentialDownload).toBe(true)
    const checking = controller.check()
    expect(controller.getState().status).toBe('checking')
    await checking
    expect(controller.getState().status).toBe('checking')
    adapter.emit('update-not-available')
    expect(controller.getState().status).toBe('not-available')
    adapter.emit('update-available', info)
    expect(controller.getState()).toMatchObject({
      status: 'available',
      availableVersion: '0.1.76',
      releaseNotes: '修复问题',
    })
    adapter.emit('download-progress', progress(10))
    expect(controller.getState()).toMatchObject({ status: 'downloading', percent: 10 })
    adapter.emit('download-progress', progress(80))
    expect(controller.getState().percent).toBe(10)
    adapter.emit('update-downloaded', info)
    expect(controller.getState()).toMatchObject({ status: 'downloaded', percent: 100 })
  })

  it('manual-required mac path never downloads/installs and reports manualRequired', async () => {
    const { controller, adapter, onBeforeInstall } = makeController({ manual: true })
    expect(adapter.autoDownload).toBe(false)
    void controller.check()
    adapter.emit('update-available', info)
    expect(controller.getState()).toMatchObject({
      status: 'manual-required',
      availableVersion: '0.1.76',
      manualRequired: true,
    })
    expect(await controller.download()).toMatchObject({ status: 'manual-required' })
    expect(adapter.downloadUpdate).not.toHaveBeenCalled()
    await expect(controller.install()).rejects.toThrow('更新尚未下载完成')
    expect(onBeforeInstall).not.toHaveBeenCalled()
  })

  it('install only works after download and marks quitting before quitAndInstall', async () => {
    const { controller, adapter, onBeforeInstall } = makeController()
    await expect(controller.install()).rejects.toThrow('更新尚未下载完成')
    void controller.check()
    adapter.emit('update-available', info)
    adapter.emit('update-downloaded', info)
    await controller.install()
    expect(onBeforeInstall).toHaveBeenCalled()
    expect(adapter.quitAndInstall).toHaveBeenCalledWith(true, true)
  })

  it('schedules automatic check ~5s and 6h interval, honors autoCheckUpdates toggle', async () => {
    const { controller, adapter } = makeController()
    controller.start(true)
    vi.advanceTimersByTime(4999)
    expect(adapter.checkForUpdates).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(adapter.checkForUpdates).toHaveBeenCalledTimes(1)
    adapter.emit('update-not-available')
    vi.advanceTimersByTime(6 * 60 * 60 * 1000)
    expect(adapter.checkForUpdates).toHaveBeenCalledTimes(2)
    adapter.emit('update-not-available')
    controller.setAutoCheck(false)
    vi.advanceTimersByTime(7 * 60 * 60 * 1000)
    expect(adapter.checkForUpdates).toHaveBeenCalledTimes(2)
    controller.start(false)
    vi.advanceTimersByTime(60_000)
    expect(adapter.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('maps errors to fixed Chinese copy without leaking raw paths and retries via check', async () => {
    const { controller, adapter, states } = makeController()
    const raw = new Error('/home/me/secret/path ERR_INTERNET_DISCONNECTED')
    adapter.emit('error', raw)
    const state = controller.getState()
    expect(state.status).toBe('error')
    expect(state.error).toBe('网络不可用，无法检查更新，请检查网络后重试')
    expect(state.error).not.toContain('/home/me')
    expect(mapUpdaterError(new Error('sha512 mismatch'))).toBe('更新包校验失败，请重试')
    adapter.checkForUpdates.mockResolvedValueOnce(undefined)
    await controller.check()
    expect(states.at(-1)?.status).toBe('checking')
    expect(controller.getState().error).toBeUndefined()
  })
})

describe('auto-install platform capability', () => {
  it('allows windows, requires Developer ID on mac and writable APPIMAGE on linux', () => {
    expect(
      isAutoInstallSupported({ platform: 'win32', execPath: '/app', runCodesign: () => null }),
    ).toBe(true)
    expect(
      isAutoInstallSupported({
        platform: 'darwin',
        execPath: '/app',
        runCodesign: () => 'Authority=Developer ID Application: Test',
      }),
    ).toBe(true)
    expect(
      isAutoInstallSupported({
        platform: 'darwin',
        execPath: '/app',
        runCodesign: () => 'Signature=adhoc',
      }),
    ).toBe(false)
    expect(
      isAutoInstallSupported({ platform: 'linux', execPath: '/app', appImage: '', runCodesign: () => null }),
    ).toBe(false)
  })
})
