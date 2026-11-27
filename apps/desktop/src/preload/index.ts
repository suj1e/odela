import { contextBridge, ipcRenderer } from 'electron'
import type { BrowserBounds, BrowserTab } from '../shared/browser'
import { BROWSER_IPC } from '../shared/browser'
import type { AppStatus, CoreEvent, OmpApi, SessionSummary } from '../shared/ipc'
import { IPC } from '../shared/ipc'

const api: OmpApi = {
  platform: process.platform,
  app: {
    getStatus: () => ipcRenderer.invoke(IPC.appGetStatus) as Promise<AppStatus>,
    onStatus: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, status: AppStatus): void => listener(status)
      ipcRenderer.on(IPC.appStatus, handler)
      return () => ipcRenderer.off(IPC.appStatus, handler)
    }
  },
  core: {
    listSessions: () => ipcRenderer.invoke(IPC.coreListSessions) as Promise<SessionSummary[]>,
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: CoreEvent): void => listener(payload)
      ipcRenderer.on(IPC.coreEvent, handler)
      return () => ipcRenderer.off(IPC.coreEvent, handler)
    }
  },
  browser: {
    create: (url?: string) => ipcRenderer.invoke(BROWSER_IPC.create, url) as Promise<BrowserTab[]>,
    close: (id: string) => ipcRenderer.invoke(BROWSER_IPC.close, id) as Promise<BrowserTab[]>,
    select: (id: string) => ipcRenderer.invoke(BROWSER_IPC.select, id) as Promise<BrowserTab[]>,
    setBounds: (bounds: BrowserBounds) => ipcRenderer.invoke(BROWSER_IPC.bounds, bounds),
    setVisible: (visible: boolean) => ipcRenderer.invoke(BROWSER_IPC.visible, visible),
    navigate: (id: string, url: string) => ipcRenderer.invoke(BROWSER_IPC.navigate, id, url),
    back: (id: string) => ipcRenderer.invoke(BROWSER_IPC.back, id),
    forward: (id: string) => ipcRenderer.invoke(BROWSER_IPC.forward, id),
    reload: (id: string) => ipcRenderer.invoke(BROWSER_IPC.reload, id),
    onUpdated: (listener: (tabs: BrowserTab[]) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, tabs: BrowserTab[]): void => listener(tabs)
      ipcRenderer.on(BROWSER_IPC.updated, handler)
      return () => ipcRenderer.off(BROWSER_IPC.updated, handler)
    }
  }
}

contextBridge.exposeInMainWorld('odela', api)
