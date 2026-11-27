import { ipcRenderer } from 'electron'
import type {
  FileContent,
  FileEntry,
  FileMetadata,
  FilesApi,
  GitDiff,
  GitDiffRequest,
  GitStatus
} from '../shared/files'
import { FILES_IPC } from '../shared/files'

export const filesApi: FilesApi = {
  list: (root, path) => ipcRenderer.invoke(FILES_IPC.list, root, path) as Promise<FileEntry[]>,
  read: (root, path) => ipcRenderer.invoke(FILES_IPC.read, root, path) as Promise<FileContent>,
  write: (root, path, content) =>
    ipcRenderer.invoke(FILES_IPC.write, root, path, content) as Promise<void>,
  metadata: (root, path) =>
    ipcRenderer.invoke(FILES_IPC.metadata, root, path) as Promise<FileMetadata>,
  createFile: (root, path) =>
    ipcRenderer.invoke(FILES_IPC.createFile, root, path) as Promise<void>,
  createDirectory: (root, path) =>
    ipcRenderer.invoke(FILES_IPC.createDirectory, root, path) as Promise<void>,
  rename: (root, from, to) =>
    ipcRenderer.invoke(FILES_IPC.rename, root, from, to) as Promise<void>,
  remove: (root, path) => ipcRenderer.invoke(FILES_IPC.remove, root, path) as Promise<void>,
  gitStatus: (root) => ipcRenderer.invoke(FILES_IPC.gitStatus, root) as Promise<GitStatus>,
  gitDiff: (root, request?: GitDiffRequest) =>
    ipcRenderer.invoke(FILES_IPC.gitDiff, root, request) as Promise<GitDiff>
}
