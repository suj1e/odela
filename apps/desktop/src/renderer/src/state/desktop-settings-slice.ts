import type { DesktopCapabilities, DesktopInfo } from '@shared/bridge'
import type { DaemonConfig } from '@shared/protocol'
import type { Preferences, PreferencesPatch } from '@shared/preferences'
import type { UpdaterState } from '@shared/updater'
import { describeBridgeError, type DesktopBridge } from '@/bridge/desktop-bridge'
import type { AppAction, AppState } from './app-reducer'

/** 设置/偏好/能力/更新相关 IPC 动作（store 的桌面配置切片）。 */
export class DesktopSettingsSlice {
  private configRequest: Promise<void> | null = null

  constructor(
    private readonly bridge: DesktopBridge,
    private readonly getState: () => AppState,
    private readonly dispatch: (action: AppAction) => void,
  ) {}

  loadConfig = async (force = false): Promise<void> => {
    if (!force && this.getState().config) return
    if (this.configRequest && !force) return this.configRequest
    this.dispatch({ type: 'config/loading' })
    const request = this.bridge
      .configGet()
      .then((config: DaemonConfig) => this.dispatch({ type: 'config/loaded', config }))
      .catch((error: unknown) =>
        this.dispatch({ type: 'config/failed', error: describeBridgeError(error) }),
      )
      .finally(() => {
        if (this.configRequest === request) this.configRequest = null
      })
    this.configRequest = request
    return request
  }

  desktopInfo = (): Promise<DesktopInfo> => this.bridge.desktopInfo()

  loadPreferences = async (): Promise<void> => {
    this.dispatch({ type: 'preferences/loading' })
    try {
      const preferences = await this.bridge.preferencesGet()
      this.dispatch({ type: 'preferences/loaded', preferences })
    } catch (error) {
      this.dispatch({ type: 'preferences/failed', error: describeBridgeError(error) })
    }
  }

  async updatePreferences(patch: PreferencesPatch): Promise<Preferences> {
    try {
      const preferences = await this.bridge.preferencesUpdate(patch)
      this.dispatch({ type: 'preferences/loaded', preferences })
      await this.loadCapabilities()
      return preferences
    } catch (error) {
      this.dispatch({ type: 'preferences/failed', error: describeBridgeError(error) })
      throw error
    }
  }

  loadCapabilities = async (): Promise<void> => {
    try {
      const capabilities: DesktopCapabilities = await this.bridge.desktopCapabilities()
      this.dispatch({ type: 'capabilities/loaded', capabilities })
    } catch {
      // 能力查询失败不阻塞聊天
    }
  }

  openNotificationSettings = async (): Promise<void> => {
    await this.bridge.openNotificationSettings()
  }

  loadUpdaterState = async (): Promise<void> => {
    try {
      const state: UpdaterState = await this.bridge.updaterGetState()
      this.dispatch({ type: 'updater/state', state })
    } catch {
      // updater 不可用时保持 null
    }
  }

  async updaterCheck(): Promise<UpdaterState> {
    const state = await this.bridge.updaterCheck()
    this.dispatch({ type: 'updater/state', state })
    return state
  }

  async updaterDownload(): Promise<UpdaterState> {
    const state = await this.bridge.updaterDownload()
    this.dispatch({ type: 'updater/state', state })
    return state
  }

  async updaterInstall(): Promise<void> {
    await this.bridge.updaterInstall()
  }

  updaterOpenDownloadPage = async (): Promise<void> => {
    await this.bridge.updaterOpenDownloadPage()
  }
}
