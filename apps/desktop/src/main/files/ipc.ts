import { ipcMain } from 'electron'
import type { FileContent, FileEntry, FileMetadata, GitDiff, GitDiffRequest, GitStatus } from '../../shared/files'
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
  ipcMain.handle(
    FILES_IPC.metadata,
    (_event, root: string, path: string): Promise<FileMetadata> => service.metadata(root, path)
  )
  ipcMain.handle(
    FILES_IPC.createFile,
    (_event, root: string, path: string): Promise<void> => service.createFile(root, path)
  )
  ipcMain.handle(
    FILES_IPC.createDirectory,
    (_event, root: string, path: string): Promise<void> => service.createDirectory(root, path)
  )
  ipcMain.handle(
    FILES_IPC.rename,
    (_event, root: string, from: string, to: string): Promise<void> =>
      service.rename(root, from, to)
  )
  ipcMain.handle(
    FILES_IPC.remove,
    (_event, root: string, path: string): Promise<void> => service.remove(root, path)
  )
  ipcMain.handle(
    FILES_IPC.gitStatus,
    (_event, root: string): Promise<GitStatus> => service.gitStatus(root)
  )
  ipcMain.handle(
    FILES_IPC.gitDiff,
    (_event, root: string, request: GitDiffRequest | undefined): Promise<GitDiff> =>
      service.gitDiff(root, request)
  )
}
