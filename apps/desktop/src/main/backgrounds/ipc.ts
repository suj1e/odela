import { BrowserWindow, ipcMain } from 'electron'
import { BACKGROUND_IPC } from '../../shared/background'
import type { BackgroundService } from './service'

export function registerBackgroundIpc(
  service: BackgroundService,
  onChanged?: () => void
): void {
  ipcMain.handle(BACKGROUND_IPC.choose, async () => {
    const next = await service.choose(BrowserWindow.getFocusedWindow())
    onChanged?.()
    return next
  })
  ipcMain.handle(BACKGROUND_IPC.remove, async () => {
    const next = await service.remove()
    onChanged?.()
    return next
  })
  ipcMain.handle(BACKGROUND_IPC.reset, async () => {
    const next = await service.reset()
    onChanged?.()
    return next
  })
}
