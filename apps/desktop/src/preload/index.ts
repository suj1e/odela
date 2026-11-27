import { contextBridge, ipcRenderer } from 'electron'
import type { AppStatus, CoreEvent, OmpApi, SessionSummary } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import type { ModelPickerResult } from '../shared/chat'
import type { WorkspaceSnapshot, WorkspaceUiAnswer, PromptImage } from '../shared/protocol'
import { browserApi } from './browser'
import { filesApi } from './files'
import { paneApi } from './pane'
import { spacesApi } from './spaces'
import { terminalApi } from './terminal'
import { updaterApi } from './updater'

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
    prompt: (sessionId: string, text: string, images?: PromptImage[]) =>
      ipcRenderer.invoke(IPC.corePrompt, sessionId, text, images) as Promise<void>,
    abort: (sessionId: string, turnId?: string) =>
      ipcRenderer.invoke(IPC.coreAbort, sessionId, turnId) as Promise<void>,
    modelPicker: (sessionId: string, query?: string) =>
      ipcRenderer.invoke(IPC.coreModelPicker, sessionId, query) as Promise<ModelPickerResult>,
    setModel: (sessionId: string, model: string) =>
      ipcRenderer.invoke(IPC.coreSetModel, sessionId, model) as Promise<void>,
    setThinking: (sessionId: string, level: string) =>
      ipcRenderer.invoke(IPC.coreSetThinking, sessionId, level) as Promise<void>,
    queueRemove: (sessionId: string, queue: 'steering' | 'followUp', message: string) =>
      ipcRenderer.invoke(IPC.coreQueue, 'remove', sessionId, queue, message) as Promise<void>,
    queuePromote: (sessionId: string, message: string) =>
      ipcRenderer.invoke(IPC.coreQueue, 'promote', sessionId, undefined, message) as Promise<void>,
    queueClear: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreQueue, 'clear', sessionId) as Promise<void>,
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
  spaces: spacesApi,
  updater: updaterApi
}

contextBridge.exposeInMainWorld('odela', api)
