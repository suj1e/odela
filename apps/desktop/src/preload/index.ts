import { contextBridge, ipcRenderer } from 'electron'
import type { AppStatus, CoreEvent, OmpApi, SessionSummary } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import type { WorkspaceSnapshot, WorkspaceUiAnswer } from '../shared/protocol'
import { browserApi } from './browser'
import { filesApi } from './files'
import { paneApi } from './pane'
import { spacesApi } from './spaces'
import { terminalApi } from './terminal'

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
  browser: browserApi,
  files: filesApi,
  terminal: terminalApi,
  pane: paneApi,
  spaces: spacesApi
}

contextBridge.exposeInMainWorld('odela', api)
