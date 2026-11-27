import { ipcMain } from 'electron'
import type { BrowserBounds, BrowserTab } from '../../shared/browser'
import { BROWSER_IPC } from '../../shared/browser'
import type { BrowserHost } from './host'

export function registerBrowserIpc(getHost: () => BrowserHost | null): void {
  const host = (): BrowserHost => {
    const current = getHost()
    if (!current) throw new Error('browser host is not ready')
    return current
  }

  ipcMain.handle(BROWSER_IPC.create, (_event, url?: string): BrowserTab[] => {
    host().createTab(url)
    return host().tabs()
  })
  ipcMain.handle(BROWSER_IPC.close, (_event, id: string): BrowserTab[] => {
    host().closeTab(id)
    return host().tabs()
  })
  ipcMain.handle(BROWSER_IPC.select, (_event, id: string): BrowserTab[] => {
    host().selectTab(id)
    return host().tabs()
  })
  ipcMain.handle(BROWSER_IPC.bounds, (_event, bounds: BrowserBounds): void => {
    host().setBounds(bounds)
  })
  ipcMain.handle(BROWSER_IPC.visible, (_event, visible: boolean): void => {
    host().setVisible(visible)
  })
  ipcMain.handle(BROWSER_IPC.navigate, (_event, id: string, url: string): void => {
    host().navigate(id, url)
  })
  ipcMain.handle(BROWSER_IPC.back, (_event, id: string): void => {
    host().back(id)
  })
  ipcMain.handle(BROWSER_IPC.forward, (_event, id: string): void => {
    host().forward(id)
  })
  ipcMain.handle(BROWSER_IPC.reload, (_event, id: string): void => {
    host().reload(id)
  })
}
