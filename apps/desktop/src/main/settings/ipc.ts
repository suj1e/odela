import { ipcMain } from 'electron'
import { SETTINGS_IPC, type DesktopSettings } from '../../shared/settings'
import type { SettingsStore } from './store'

export function registerSettingsIpc(store: SettingsStore): void {
  ipcMain.handle(SETTINGS_IPC.get, () => store.get())
  ipcMain.handle(SETTINGS_IPC.update, (_event, patch: Partial<DesktopSettings>) =>
    store.update(patch)
  )
  ipcMain.handle(SETTINGS_IPC.reset, () => store.reset())
}
