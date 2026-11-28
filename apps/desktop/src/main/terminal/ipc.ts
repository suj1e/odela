import { ipcMain } from 'electron'
import { TERMINAL_IPC } from '../../shared/terminal'
import type { TerminalHost } from './host'

export function registerTerminalIpc(getHost: () => TerminalHost | null): void {
  const host = (): TerminalHost => {
    const current = getHost()
    if (!current) throw new Error('terminal host is not ready')
    return current
  }

  ipcMain.handle(
    TERMINAL_IPC.create,
    (_event, root: string, cols: number, rows: number): string => host().create(root, cols, rows)
  )
  ipcMain.handle(TERMINAL_IPC.input, (_event, id: string, data: string): void => {
    host().input(id, data)
  })
  ipcMain.handle(TERMINAL_IPC.resize, (_event, id: string, cols: number, rows: number): void => {
    host().resize(id, cols, rows)
  })
  ipcMain.handle(TERMINAL_IPC.close, (_event, id: string): void => {
    host().close(id)
  })
}
