import { ipcRenderer } from 'electron'
import type { PluginsApi } from '../shared/plugins'
import { PLUGINS_IPC } from '../shared/plugins'

export const pluginsApi: PluginsApi = {
  list: () => ipcRenderer.invoke(PLUGINS_IPC.list),
  install: (source) => ipcRenderer.invoke(PLUGINS_IPC.install, source),
  installLocal: (path) => ipcRenderer.invoke(PLUGINS_IPC.installLocal, path),
  pickFolder: () => ipcRenderer.invoke(PLUGINS_IPC.pickFolder),
  setEnabled: (id, enabled) => ipcRenderer.invoke(PLUGINS_IPC.setEnabled, id, enabled),
  remove: (id) => ipcRenderer.invoke(PLUGINS_IPC.remove, id),
  onChanged: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on(PLUGINS_IPC.changed, handler)
    return () => ipcRenderer.off(PLUGINS_IPC.changed, handler)
  }
}
