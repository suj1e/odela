import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { isAbsolute, resolve } from 'node:path'
import type { CreateSpaceInput, Space, UpdateSpaceInput } from '../../shared/spaces'
import { isSpaceHarness, normalizeSpaceFolder, SPACES_IPC } from '../../shared/spaces'
import type { SpacesStore } from './store'
import { mainT } from '../i18n'

/**
 * Registers the spaces IPC surface. Folder paths are only trusted after they
 * come out of the OS picker; renderer-supplied paths are rejected otherwise.
 */
export function registerSpacesIpc(store: SpacesStore): void {
  const approvedFolders = new Set<string>()

  async function pickFolder(event: IpcMainInvokeEvent): Promise<string | null> {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: mainT('spaces.pickFolderTitle'),
      buttonLabel: mainT('spaces.pickFolderButton'),
      properties: ['openDirectory', 'createDirectory', 'dontAddToRecent']
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null

    const folder = resolve(result.filePaths[0])
    approvedFolders.add(normalizeSpaceFolder(folder))
    return folder
  }

  ipcMain.handle(SPACES_IPC.list, (): Promise<Space[]> => store.list())

  ipcMain.handle(SPACES_IPC.pickFolder, (event): Promise<string | null> => pickFolder(event))

  ipcMain.handle(SPACES_IPC.create, async (event, raw: unknown): Promise<Space> => {
    if (typeof raw !== 'object' || raw === null) throw new Error('invalid space input')
    if (!('name' in raw) || typeof raw.name !== 'string') {
      throw new Error('space name is required')
    }
    if (!('harness' in raw) || !isSpaceHarness(raw.harness)) {
      throw new Error('space harness must be omp or pi')
    }

    const input: CreateSpaceInput = { name: raw.name, harness: raw.harness }
    if ('folder' in raw && raw.folder !== undefined) {
      if (typeof raw.folder !== 'string') throw new Error('invalid space folder')
      input.folder = raw.folder
    }

    let folder: string
    if (!input.folder) {
      const picked = await pickFolder(event)
      if (!picked) throw new Error('space folder selection was cancelled')
      folder = picked
    } else {
      if (!isAbsolute(input.folder)) {
        throw new Error('space folder must come from the system picker')
      }
      folder = resolve(input.folder)
      if (!approvedFolders.has(normalizeSpaceFolder(folder))) {
        throw new Error('space folder must come from the system picker')
      }
    }

    const space = await store.create({ ...input, folder })
    approvedFolders.delete(normalizeSpaceFolder(folder))
    return space
  })

  ipcMain.handle(SPACES_IPC.update, (_event, id: unknown, raw: unknown): Promise<Space> => {
    if (typeof id !== 'string' || !id) throw new Error('invalid space id')
    if (typeof raw !== 'object' || raw === null) throw new Error('invalid space update')
    if ('folder' in raw) throw new Error('space folder cannot be changed')

    const patch: UpdateSpaceInput = {}
    if ('name' in raw) {
      if (typeof raw.name !== 'string') throw new Error('invalid space name')
      patch.name = raw.name
    }
    if ('harness' in raw) {
      if (!isSpaceHarness(raw.harness)) throw new Error('space harness must be omp or pi')
      patch.harness = raw.harness
    }
    if ('lastSessionId' in raw) {
      if (raw.lastSessionId !== null && typeof raw.lastSessionId !== 'string') {
        throw new Error('invalid last session id')
      }
      patch.lastSessionId = raw.lastSessionId
    }
    if (Object.keys(patch).length === 0) throw new Error('space update is empty')

    return store.update(id, patch)
  })

  ipcMain.handle(SPACES_IPC.delete, (_event, id: unknown): Promise<Space[]> => {
    if (typeof id !== 'string' || !id) throw new Error('invalid space id')
    return store.remove(id)
  })

  ipcMain.handle(SPACES_IPC.select, (_event, id: unknown): Promise<Space> => {
    if (typeof id !== 'string' || !id) throw new Error('invalid space id')
    return store.select(id)
  })
}
