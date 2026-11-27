import { ipcMain } from 'electron'
import type { FileContent, FileEntry } from '../../shared/files'
import { FILES_IPC } from '../../shared/files'
import type { FilesService } from './service'

export function registerFilesIpc(service: FilesService): void {
  ipcMain.handle(
    FILES_IPC.list,
    (_event, root: string, path: string): Promise<FileEntry[]> => service.list(root, path)
  )
  ipcMain.handle(
    FILES_IPC.read,
    (_event, root: string, path: string): Promise<FileContent> => service.read(root, path)
  )
  ipcMain.handle(
    FILES_IPC.write,
    (_event, root: string, path: string, content: string): Promise<void> =>
      service.write(root, path, content)
  )
}
