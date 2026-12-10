import { ipcRenderer } from 'electron'
import { BACKGROUND_IPC, type BackgroundApi } from '../shared/background'

export const backgroundApi: BackgroundApi = {
  choose: () =>
    ipcRenderer.invoke(BACKGROUND_IPC.choose) as ReturnType<BackgroundApi['choose']>,
  remove: () =>
    ipcRenderer.invoke(BACKGROUND_IPC.remove) as ReturnType<BackgroundApi['remove']>,
  reset: () => ipcRenderer.invoke(BACKGROUND_IPC.reset) as ReturnType<BackgroundApi['reset']>
}
