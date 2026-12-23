import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, type BridgeEvent, type OdelaBridge } from '@shared/bridge'

// 只暴露按意图区分的窄方法；renderer 不拿 ipcRenderer / Node / Electron API。
const bridge: OdelaBridge = {
  desktopInfo: () => ipcRenderer.invoke(IPC_CHANNELS.desktopInfo),
  desktopCapabilities: () => ipcRenderer.invoke(IPC_CHANNELS.desktopCapabilities),
  openNotificationSettings: () => ipcRenderer.invoke(IPC_CHANNELS.openNotificationSettings),
  connectionStatus: () => ipcRenderer.invoke(IPC_CHANNELS.connectionStatus),
  reconnect: () => ipcRenderer.invoke(IPC_CHANNELS.reconnect),
  uiReportState: (state) => ipcRenderer.send(IPC_CHANNELS.uiReportState, state),
  preferences: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.preferencesGet),
    update: (patch) => ipcRenderer.invoke(IPC_CHANNELS.preferencesUpdate, patch),
  },
  config: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.configGet),
  },
  bots: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.botsList),
    suggest: (input) => ipcRenderer.invoke(IPC_CHANNELS.botsSuggest, input),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.botsCreate, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.botsUpdate, input),
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.botsDelete, id),
  },
  messages: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.messagesList, input),
    sendToBot: (input) => ipcRenderer.invoke(IPC_CHANNELS.messagesSendToBot, input),
    answer: (input) => ipcRenderer.invoke(IPC_CHANNELS.messagesAnswer, input),
    markRead: (input) => ipcRenderer.invoke(IPC_CHANNELS.messagesMarkRead, input),
    context: (input) => ipcRenderer.invoke(IPC_CHANNELS.messagesContext, input),
  },
  search: {
    query: (input) => ipcRenderer.invoke(IPC_CHANNELS.searchQuery, input),
  },
  attachments: {
    pick: (input) => ipcRenderer.invoke(IPC_CHANNELS.attachmentsPick, input),
    discard: (input) => ipcRenderer.invoke(IPC_CHANNELS.attachmentsDiscard, input),
    open: (input) => ipcRenderer.invoke(IPC_CHANNELS.attachmentsOpen, input),
    reveal: (input) => ipcRenderer.invoke(IPC_CHANNELS.attachmentsReveal, input),
  },
  updater: {
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.updaterGetState),
    check: () => ipcRenderer.invoke(IPC_CHANNELS.updaterCheck),
    download: () => ipcRenderer.invoke(IPC_CHANNELS.updaterDownload),
    install: () => ipcRenderer.invoke(IPC_CHANNELS.updaterInstall),
    openDownloadPage: () => ipcRenderer.invoke(IPC_CHANNELS.updaterOpenDownloadPage),
  },
  subscribe: (listener) => {
    const handler = (_event: unknown, payload: BridgeEvent) => listener(payload)
    ipcRenderer.on(IPC_CHANNELS.bridgeEvent, handler)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.bridgeEvent, handler)
    }
  },
}

contextBridge.exposeInMainWorld('odela', bridge)
