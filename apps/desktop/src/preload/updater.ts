import { ipcRenderer } from 'electron'
import type { ChangelogEntry, UpdaterApi, UpdaterState } from '../shared/updater'
import { UPDATER_IPC } from '../shared/updater'

export const updaterApi: UpdaterApi = {
  getStatus: () => ipcRenderer.invoke(UPDATER_IPC.getStatus) as Promise<UpdaterState>,
  getChangelog: () => ipcRenderer.invoke(UPDATER_IPC.changelog) as Promise<ChangelogEntry[]>,
  check: () => ipcRenderer.invoke(UPDATER_IPC.check) as Promise<void>,
  download: () => ipcRenderer.invoke(UPDATER_IPC.download) as Promise<void>,
  install: () => ipcRenderer.invoke(UPDATER_IPC.install) as Promise<void>,
  onStatus: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: UpdaterState): void =>
      listener(state)
    ipcRenderer.on(UPDATER_IPC.status, handler)
    return () => ipcRenderer.off(UPDATER_IPC.status, handler)
  }
}
