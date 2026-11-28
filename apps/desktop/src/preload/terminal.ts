import { ipcRenderer } from 'electron'
import type { TerminalApi, TerminalData, TerminalExit } from '../shared/terminal'
import { TERMINAL_IPC } from '../shared/terminal'

export const terminalApi: TerminalApi = {
  create: (root, cols, rows) =>
    ipcRenderer.invoke(TERMINAL_IPC.create, root, cols, rows) as Promise<string>,
  input: (id, data) => ipcRenderer.invoke(TERMINAL_IPC.input, id, data) as Promise<void>,
  resize: (id, cols, rows) =>
    ipcRenderer.invoke(TERMINAL_IPC.resize, id, cols, rows) as Promise<void>,
  close: (id) => ipcRenderer.invoke(TERMINAL_IPC.close, id) as Promise<void>,
  onData: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: TerminalData): void =>
      listener(payload)
    ipcRenderer.on(TERMINAL_IPC.data, handler)
    return () => ipcRenderer.off(TERMINAL_IPC.data, handler)
  },
  onExit: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: TerminalExit): void =>
      listener(payload)
    ipcRenderer.on(TERMINAL_IPC.exit, handler)
    return () => ipcRenderer.off(TERMINAL_IPC.exit, handler)
  }
}
