import { ipcRenderer } from 'electron'
import type { SettingsApi } from '../shared/settings'
import { SETTINGS_IPC } from '../shared/settings'

export const settingsApi: SettingsApi = {
  get: () => ipcRenderer.invoke(SETTINGS_IPC.get) as ReturnType<SettingsApi['get']>,
  update: (patch) =>
    ipcRenderer.invoke(SETTINGS_IPC.update, patch) as ReturnType<SettingsApi['update']>,
  reset: () => ipcRenderer.invoke(SETTINGS_IPC.reset) as ReturnType<SettingsApi['reset']>
}
