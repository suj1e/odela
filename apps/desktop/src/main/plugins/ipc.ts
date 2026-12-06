import { BrowserWindow, dialog, ipcMain, net, protocol } from 'electron'
import { pathToFileURL } from 'node:url'
import { PLUGINS_IPC } from '../../shared/plugins'
import type { PluginService } from './service'

export function registerPluginProtocol(service: PluginService): void {
  protocol.handle('odela-plugin', async (request) => {
    try {
      const url = new URL(request.url)
      const id = url.hostname
      const relative = url.pathname.replace(/^\/+/, '')
      const file = await service.filePath(id, relative)
      return net.fetch(pathToFileURL(file).toString())
    } catch (error) {
      console.error('[plugins] protocol request failed', error)
      return new Response('Plugin file not found', { status: 404 })
    }
  })
}

export function registerPluginsIpc(service: PluginService): void {
  ipcMain.handle(PLUGINS_IPC.list, () => service.list())
  ipcMain.handle(PLUGINS_IPC.preview, (_event, source: string) => service.preview(source))
  ipcMain.handle(PLUGINS_IPC.previewLocal, (_event, path: string) => service.previewLocal(path))
  ipcMain.handle(PLUGINS_IPC.installPreview, (_event, token: string) =>
    service.installPreview(token)
  )
  ipcMain.handle(PLUGINS_IPC.discardPreview, (_event, token: string) =>
    service.discardPreview(token)
  )
  ipcMain.handle(PLUGINS_IPC.update, (_event, id: string) => service.update(id))
  ipcMain.handle(PLUGINS_IPC.rollback, (_event, id: string) => service.rollback(id))
  ipcMain.handle(PLUGINS_IPC.setEnabled, (_event, id: string, enabled: boolean) =>
    service.setEnabled(id, enabled)
  )
  ipcMain.handle(PLUGINS_IPC.remove, (_event, id: string) => service.remove(id))
  ipcMain.handle(PLUGINS_IPC.pickFolder, async () => {
    const window = BrowserWindow.getFocusedWindow()
    const options = { properties: ['openDirectory' as const], title: 'Select plugin folder' }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
}
