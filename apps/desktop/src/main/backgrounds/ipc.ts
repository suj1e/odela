import { BrowserWindow, ipcMain } from 'electron'
import { BACKGROUND_IPC } from '../../shared/background'
import type { BackgroundService } from './service'

export function registerBackgroundIpc(service: BackgroundService): void {
  ipcMain.handle(BACKGROUND_IPC.choose, () =>
    service.choose(BrowserWindow.getFocusedWindow())
  )
  ipcMain.handle(BACKGROUND_IPC.remove, () => service.remove())
  ipcMain.handle(BACKGROUND_IPC.reset, () => service.reset())
}
