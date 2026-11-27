import { ipcRenderer } from 'electron'
import type { CreateSpaceInput, Space, SpacesApi, UpdateSpaceInput } from '../shared/spaces'
import { SPACES_IPC } from '../shared/spaces'

export const spacesApi: SpacesApi = {
  list: () => ipcRenderer.invoke(SPACES_IPC.list) as Promise<Space[]>,
  pickFolder: () => ipcRenderer.invoke(SPACES_IPC.pickFolder) as Promise<string | null>,
  create: (input: CreateSpaceInput) =>
    ipcRenderer.invoke(SPACES_IPC.create, input) as Promise<Space>,
  update: (id: string, patch: UpdateSpaceInput) =>
    ipcRenderer.invoke(SPACES_IPC.update, id, patch) as Promise<Space>,
  delete: (id: string) => ipcRenderer.invoke(SPACES_IPC.delete, id) as Promise<Space[]>,
  select: (id: string) => ipcRenderer.invoke(SPACES_IPC.select, id) as Promise<Space>
}
