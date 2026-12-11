import { ipcMain } from 'electron'
import { SETTINGS_IPC, type DesktopSettings } from '../../shared/settings'
import type { SettingsStore } from './store'

export function registerSettingsIpc(
  store: SettingsStore,
  onUpdated?: () => void
): void {
  ipcMain.handle(SETTINGS_IPC.get, () => store.get())
  ipcMain.handle(SETTINGS_IPC.update, async (_event, patch: Partial<DesktopSettings>) => {
    const next = await store.update(patch)
    onUpdated?.()
    return next
  })
}
