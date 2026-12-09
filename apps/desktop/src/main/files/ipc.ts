import { ipcMain, shell } from 'electron'
import { isAbsolute } from 'node:path'
import type { FileContent, FileDocument, FileEntry, FileImage, FileMetadata, GitDiff, GitDiffRequest, GitStatus } from '../../shared/files'
import { FILES_IPC } from '../../shared/files'
import type { FilesService } from './service'

export function registerFilesIpc(service: FilesService): void {
  ipcMain.handle(
    FILES_IPC.resolveDocument,
    (_event, cwd: string, path: string): Promise<string> => service.resolveDocument(cwd, path)
  )
  ipcMain.handle(
    FILES_IPC.openDocument,
    (_event, path: string): Promise<FileDocument> => service.openDocument(path)
  )
  ipcMain.handle(
    FILES_IPC.writeDocument,
    (_event, path: string, content: string): Promise<void> => service.writeDocument(path, content)
  )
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
    FILES_IPC.readImage,
    (_event, root: string, path: string): Promise<FileImage> => service.readImage(root, path)
  )
  ipcMain.handle(
    FILES_IPC.search,
    (_event, root: string, query: string): Promise<FileEntry[]> => service.search(root, query)
  )
  ipcMain.handle(
    FILES_IPC.reveal,
    async (_event, root: string, path: string): Promise<void> => {
      shell.showItemInFolder(await service.absolutePath(root, path))
    }
  )
  ipcMain.handle(FILES_IPC.revealPath, (_event, path: string): void => {
    if (typeof path !== 'string' || !path || path.includes('\0') || !isAbsolute(path)) {
      throw new Error('invalid path')
    }
    shell.showItemInFolder(path)
  })
  ipcMain.handle(FILES_IPC.openPath, async (_event, path: string): Promise<void> => {
    if (typeof path !== 'string' || !path || path.includes('\0') || !isAbsolute(path)) {
      throw new Error('invalid path')
    }
    const error = await shell.openPath(path)
    if (error) throw new Error(error)
  })
  ipcMain.handle(FILES_IPC.openExternal, async (_event, url: string): Promise<void> => {
    const target = new URL(url)
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      throw new Error('unsupported link protocol')
    }
    await shell.openExternal(target.toString())
  })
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
