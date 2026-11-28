import { ipcRenderer } from 'electron'
import type { PaneApi, PaneCloseEvent, PaneOpenEvent } from '../shared/pane'
import { PANE_IPC } from '../shared/pane'

export const paneApi: PaneApi = {
  onOpen: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: PaneOpenEvent): void =>
      listener(payload)
    ipcRenderer.on(PANE_IPC.open, handler)
    return () => ipcRenderer.off(PANE_IPC.open, handler)
  },
  onClose: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: PaneCloseEvent): void =>
      listener(payload)
    ipcRenderer.on(PANE_IPC.close, handler)
    return () => ipcRenderer.off(PANE_IPC.close, handler)
  }
}
