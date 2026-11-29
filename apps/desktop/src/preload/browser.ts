import { ipcRenderer } from 'electron'
import type {
  BrowserApi,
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
} from '../shared/browser'
import { BROWSER_IPC } from '../shared/browser'

export const browserApi: BrowserApi = {
  create: (url?: string) =>
    ipcRenderer.invoke(BROWSER_IPC.create, url) as Promise<BrowserTab[]>,
  close: (id: string) => ipcRenderer.invoke(BROWSER_IPC.close, id) as Promise<BrowserTab[]>,
  select: (id: string) => ipcRenderer.invoke(BROWSER_IPC.select, id) as Promise<BrowserTab[]>,
  setBounds: (bounds: BrowserBounds) =>
    ipcRenderer.invoke(BROWSER_IPC.bounds, bounds) as Promise<void>,
  setVisible: (visible: boolean) =>
    ipcRenderer.invoke(BROWSER_IPC.visible, visible) as Promise<void>,
  setTabBounds: (id: string, bounds: BrowserBounds) =>
    ipcRenderer.invoke(BROWSER_IPC.tabBounds, id, bounds) as Promise<void>,
  setTabVisible: (id: string, visible: boolean) =>
    ipcRenderer.invoke(BROWSER_IPC.tabVisible, id, visible) as Promise<void>,
  navigate: (id: string, url: string) =>
    ipcRenderer.invoke(BROWSER_IPC.navigate, id, url) as Promise<void>,
  back: (id: string) => ipcRenderer.invoke(BROWSER_IPC.back, id) as Promise<void>,
  forward: (id: string) => ipcRenderer.invoke(BROWSER_IPC.forward, id) as Promise<void>,
  reload: (id: string) => ipcRenderer.invoke(BROWSER_IPC.reload, id) as Promise<void>,
  history: (limit?: number) =>
    ipcRenderer.invoke(BROWSER_IPC.history, limit) as Promise<BrowserHistoryEntry[]>,
  clearHistory: () => ipcRenderer.invoke(BROWSER_IPC.clearHistory) as Promise<void>,
  downloads: () => ipcRenderer.invoke(BROWSER_IPC.downloads) as Promise<BrowserDownload[]>,
  clearDownloads: () => ipcRenderer.invoke(BROWSER_IPC.clearDownloads) as Promise<void>,
  openDownload: (id: string) =>
    ipcRenderer.invoke(BROWSER_IPC.openDownload, id) as Promise<void>,
  find: (id: string, text: string, options?: BrowserFindOptions) =>
    ipcRenderer.invoke(BROWSER_IPC.find, id, text, options) as Promise<BrowserFindResult>,
  stopFind: (id: string, action?: BrowserFindStopAction) =>
    ipcRenderer.invoke(BROWSER_IPC.stopFind, id, action) as Promise<void>,
  getZoom: (id: string) => ipcRenderer.invoke(BROWSER_IPC.getZoom, id) as Promise<number>,
  setZoom: (id: string, factor: number) =>
    ipcRenderer.invoke(BROWSER_IPC.setZoom, id, factor) as Promise<number>,
  screenshot: (id: string) =>
    ipcRenderer.invoke(BROWSER_IPC.screenshot, id) as Promise<BrowserScreenshot>,
  click: (id: string, selector: string) =>
    ipcRenderer.invoke(BROWSER_IPC.click, id, selector) as Promise<void>,
  fill: (id: string, selector: string, text: string) =>
    ipcRenderer.invoke(BROWSER_IPC.fill, id, selector, text) as Promise<void>,
  type: (id: string, selector: string, text: string) =>
    ipcRenderer.invoke(BROWSER_IPC.type, id, selector, text) as Promise<void>,
  press: (id: string, key: string) =>
    ipcRenderer.invoke(BROWSER_IPC.press, id, key) as Promise<void>,
  snapshot: (id: string) =>
    ipcRenderer.invoke(BROWSER_IPC.snapshot, id) as Promise<BrowserPageSnapshot>,
  evaluate: (id: string, script: string) =>
    ipcRenderer.invoke(BROWSER_IPC.evaluate, id, script) as Promise<BrowserEvalResult>,
  content: (id: string, source: BrowserContentSource) =>
    ipcRenderer.invoke(BROWSER_IPC.content, id, source) as Promise<void>,
  onUpdated: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, tabs: BrowserTab[]): void =>
      listener(tabs)
    ipcRenderer.on(BROWSER_IPC.updated, handler)
    return () => ipcRenderer.off(BROWSER_IPC.updated, handler)
  },
  onDownloads: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      downloads: BrowserDownload[]
    ): void => listener(downloads)
    ipcRenderer.on(BROWSER_IPC.downloadsUpdated, handler)
    return () => ipcRenderer.off(BROWSER_IPC.downloadsUpdated, handler)
  }
}
