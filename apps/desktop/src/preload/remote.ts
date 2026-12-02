import { ipcRenderer } from 'electron'
import type { RemoteAccessInfo, RemoteApi } from '../shared/remote'
import { REMOTE_IPC } from '../shared/remote'

export const remoteApi: RemoteApi = {
  getInfo: () => ipcRenderer.invoke(REMOTE_IPC.getInfo) as Promise<RemoteAccessInfo>,
  start: () => ipcRenderer.invoke(REMOTE_IPC.start) as Promise<RemoteAccessInfo>,
  stop: () => ipcRenderer.invoke(REMOTE_IPC.stop) as Promise<RemoteAccessInfo>,
  onInfo: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, info: RemoteAccessInfo): void =>
      listener(info)
    ipcRenderer.on(REMOTE_IPC.info, handler)
    return () => ipcRenderer.off(REMOTE_IPC.info, handler)
  }
}
