import { ipcMain } from 'electron'
import type { RemoteAccessInfo } from '../../shared/remote'
import { REMOTE_IPC } from '../../shared/remote'
import type { RemoteService } from './service'
import { mainT } from '../i18n'

export function registerRemoteIpc(getService: () => RemoteService | null): void {
  const service = (): RemoteService => {
    const current = getService()
    if (!current) throw new Error(mainT('remote.notReady'))
    return current
  }

  ipcMain.handle(REMOTE_IPC.getInfo, (): RemoteAccessInfo => service().getInfo())
  ipcMain.handle(REMOTE_IPC.start, (): Promise<RemoteAccessInfo> => service().start())
  ipcMain.handle(REMOTE_IPC.stop, (): Promise<RemoteAccessInfo> => service().stop())
}
