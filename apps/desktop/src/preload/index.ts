import { contextBridge, ipcRenderer } from 'electron'
import type { BrowserBounds, BrowserTab } from '../shared/browser'
import { BROWSER_IPC } from '../shared/browser'
import type { FileContent, FileEntry } from '../shared/files'
import { FILES_IPC } from '../shared/files'
import type { AppStatus, CoreEvent, OmpApi, SessionSummary } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import type { TerminalData, TerminalExit } from '../shared/terminal'
import { TERMINAL_IPC } from '../shared/terminal'
import type { WorkspaceSnapshot, WorkspaceUiAnswer } from '../shared/protocol'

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
    openSession: (session: SessionSummary) =>
      ipcRenderer.invoke(IPC.coreOpenSession, session) as Promise<WorkspaceSnapshot>,
    snapshot: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreSnapshot, sessionId) as Promise<WorkspaceSnapshot>,
    prompt: (sessionId: string, text: string) =>
      ipcRenderer.invoke(IPC.corePrompt, sessionId, text) as Promise<void>,
    abort: (sessionId: string, turnId?: string) =>
      ipcRenderer.invoke(IPC.coreAbort, sessionId, turnId) as Promise<void>,
    respondUi: (
      sessionId: string,
      requestId: string,
      action: 'submit' | 'cancel',
      answer?: WorkspaceUiAnswer,
      value?: Record<string, unknown>
    ) =>
      ipcRenderer.invoke(
        IPC.coreUiResponse,
        sessionId,
        requestId,
        action,
        answer,
        value
      ) as Promise<void>,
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
  },
  files: {
    list: (root: string, path: string) =>
      ipcRenderer.invoke(FILES_IPC.list, root, path) as Promise<FileEntry[]>,
    read: (root: string, path: string) =>
      ipcRenderer.invoke(FILES_IPC.read, root, path) as Promise<FileContent>,
    write: (root: string, path: string, content: string) =>
      ipcRenderer.invoke(FILES_IPC.write, root, path, content) as Promise<void>
  },
  terminal: {
    create: (root: string, cols: number, rows: number) =>
      ipcRenderer.invoke(TERMINAL_IPC.create, root, cols, rows) as Promise<string>,
    input: (id: string, data: string) =>
      ipcRenderer.invoke(TERMINAL_IPC.input, id, data) as Promise<void>,
    resize: (id: string, cols: number, rows: number) =>
      ipcRenderer.invoke(TERMINAL_IPC.resize, id, cols, rows) as Promise<void>,
    close: (id: string) => ipcRenderer.invoke(TERMINAL_IPC.close, id) as Promise<void>,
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
}

contextBridge.exposeInMainWorld('odela', api)
