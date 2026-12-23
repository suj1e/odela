import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, type BridgeEvent, type OdelaBridge } from '@shared/bridge'

// 只暴露按意图区分的窄方法；renderer 不拿 ipcRenderer / Node / Electron API。
const bridge: OdelaBridge = {
  desktopInfo: () => ipcRenderer.invoke(IPC_CHANNELS.desktopInfo),
  connectionStatus: () => ipcRenderer.invoke(IPC_CHANNELS.connectionStatus),
  reconnect: () => ipcRenderer.invoke(IPC_CHANNELS.reconnect),
  config: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.configGet),
  },
  bots: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.botsList),
    suggest: (input) => ipcRenderer.invoke(IPC_CHANNELS.botsSuggest, input),
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.botsCreate, input),
    delete: (id) => ipcRenderer.invoke(IPC_CHANNELS.botsDelete, id),
  },
  messages: {
    list: (input) => ipcRenderer.invoke(IPC_CHANNELS.messagesList, input),
    sendToBot: (input) => ipcRenderer.invoke(IPC_CHANNELS.messagesSendToBot, input),
    answer: (input) => ipcRenderer.invoke(IPC_CHANNELS.messagesAnswer, input),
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
