import { ipcRenderer } from 'electron'
import type { PluginsApi } from '../shared/plugins'
import { PLUGINS_IPC } from '../shared/plugins'

export const pluginsApi: PluginsApi = {
  list: () => ipcRenderer.invoke(PLUGINS_IPC.list),
  preview: (source) => ipcRenderer.invoke(PLUGINS_IPC.preview, source),
  previewLocal: (path) => ipcRenderer.invoke(PLUGINS_IPC.previewLocal, path),
  installPreview: (token) => ipcRenderer.invoke(PLUGINS_IPC.installPreview, token),
  discardPreview: (token) => ipcRenderer.invoke(PLUGINS_IPC.discardPreview, token),
  update: (id) => ipcRenderer.invoke(PLUGINS_IPC.update, id),
  rollback: (id) => ipcRenderer.invoke(PLUGINS_IPC.rollback, id),
  pickFolder: () => ipcRenderer.invoke(PLUGINS_IPC.pickFolder),
  setEnabled: (id, enabled) => ipcRenderer.invoke(PLUGINS_IPC.setEnabled, id, enabled),
  remove: (id) => ipcRenderer.invoke(PLUGINS_IPC.remove, id),
  onChanged: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on(PLUGINS_IPC.changed, handler)
    return () => ipcRenderer.off(PLUGINS_IPC.changed, handler)
  }
}
