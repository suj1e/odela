import { ipcMain } from 'electron'
import type {
  BrowserBounds,
  BrowserContentSource,
  BrowserDownload,
  BrowserEvalResult,
  BrowserFindOptions,
  BrowserFindResult,
  BrowserFindStopAction,
  BrowserHistoryEntry,
  BrowserPageSnapshot,
  BrowserScreenshot,
  BrowserTab
} from '../../shared/browser'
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
  ipcMain.handle(BROWSER_IPC.tabBounds, (_event, id: string, bounds: BrowserBounds): void => {
    host().setTabBounds(id, bounds)
  })
  ipcMain.handle(BROWSER_IPC.tabVisible, (_event, id: string, visible: boolean): void => {
    host().setTabVisible(id, visible)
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
  ipcMain.handle(
    BROWSER_IPC.history,
    (_event, limit?: number): Promise<BrowserHistoryEntry[]> => host().listHistory(limit)
  )
  ipcMain.handle(BROWSER_IPC.clearHistory, (): Promise<void> => host().clearHistory())
  ipcMain.handle(BROWSER_IPC.downloads, (): BrowserDownload[] => host().listDownloads())
  ipcMain.handle(BROWSER_IPC.clearDownloads, (): void => {
    host().clearDownloads()
  })
  ipcMain.handle(BROWSER_IPC.openDownload, (_event, id: string): Promise<void> =>
    host().openDownload(id)
  )
  ipcMain.handle(
    BROWSER_IPC.find,
    (_event, id: string, text: string, options?: BrowserFindOptions): Promise<BrowserFindResult> =>
      host().find(id, text, options)
  )
  ipcMain.handle(
    BROWSER_IPC.stopFind,
    (_event, id: string, action?: BrowserFindStopAction): void => {
      host().stopFind(id, action)
    }
  )
  ipcMain.handle(BROWSER_IPC.getZoom, (_event, id: string): number => host().getZoom(id))
  ipcMain.handle(BROWSER_IPC.setZoom, (_event, id: string, factor: number): number =>
    host().setZoom(id, factor)
  )
  ipcMain.handle(BROWSER_IPC.screenshot, (_event, id: string): Promise<BrowserScreenshot> =>
    host().screenshot(id)
  )
  ipcMain.handle(BROWSER_IPC.click, (_event, id: string, selector: string): Promise<void> =>
    host().click(id, selector)
  )
  ipcMain.handle(
    BROWSER_IPC.fill,
    (_event, id: string, selector: string, text: string): Promise<void> =>
      host().fill(id, selector, text)
  )
  ipcMain.handle(
    BROWSER_IPC.type,
    (_event, id: string, selector: string, text: string): Promise<void> =>
      host().type(id, selector, text)
  )
  ipcMain.handle(BROWSER_IPC.press, (_event, id: string, key: string): Promise<void> =>
    host().press(id, key)
  )
  ipcMain.handle(BROWSER_IPC.snapshot, (_event, id: string): Promise<BrowserPageSnapshot> =>
    host().snapshot(id)
  )
  ipcMain.handle(
    BROWSER_IPC.evaluate,
    (_event, id: string, script: string): Promise<BrowserEvalResult> =>
      host().evaluate(id, script)
  )
  ipcMain.handle(
    BROWSER_IPC.content,
    (_event, id: string, source: BrowserContentSource): Promise<void> =>
      host().content(id, source)
  )
}
