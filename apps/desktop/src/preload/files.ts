import { ipcRenderer, webUtils } from 'electron'
import type {
  FileContent,
  FileDocument,
  FileEntry,
  FileMetadata,
  FileImage,
  FilesApi,
  GitDiff,
  GitDiffRequest,
  GitStatus
} from '../shared/files'
import { FILES_IPC } from '../shared/files'

export const filesApi: FilesApi = {
  getPathForFile: (file) =>
    webUtils.getPathForFile(file as Parameters<typeof webUtils.getPathForFile>[0]),
  resolveDocument: (cwd, path) =>
    ipcRenderer.invoke(FILES_IPC.resolveDocument, cwd, path) as Promise<string>,
  openDocument: (path) =>
    ipcRenderer.invoke(FILES_IPC.openDocument, path) as Promise<FileDocument>,
  writeDocument: (path, content) =>
    ipcRenderer.invoke(FILES_IPC.writeDocument, path, content) as Promise<void>,
  list: (root, path) => ipcRenderer.invoke(FILES_IPC.list, root, path) as Promise<FileEntry[]>,
  read: (root, path) => ipcRenderer.invoke(FILES_IPC.read, root, path) as Promise<FileContent>,
  write: (root, path, content) =>
    ipcRenderer.invoke(FILES_IPC.write, root, path, content) as Promise<void>,
  metadata: (root, path) =>
    ipcRenderer.invoke(FILES_IPC.metadata, root, path) as Promise<FileMetadata>,
  readImage: (root, path) =>
    ipcRenderer.invoke(FILES_IPC.readImage, root, path) as Promise<FileImage>,
  openExternal: (url) => ipcRenderer.invoke(FILES_IPC.openExternal, url) as Promise<void>,
  openPath: (path) => ipcRenderer.invoke(FILES_IPC.openPath, path) as Promise<void>,
  createFile: (root, path) =>
    ipcRenderer.invoke(FILES_IPC.createFile, root, path) as Promise<void>,
  createDirectory: (root, path) =>
    ipcRenderer.invoke(FILES_IPC.createDirectory, root, path) as Promise<void>,
  rename: (root, from, to) =>
    ipcRenderer.invoke(FILES_IPC.rename, root, from, to) as Promise<void>,
  remove: (root, path) => ipcRenderer.invoke(FILES_IPC.remove, root, path) as Promise<void>,
  search: (root, query) => ipcRenderer.invoke(FILES_IPC.search, root, query) as Promise<FileEntry[]>,
  reveal: (root, path) => ipcRenderer.invoke(FILES_IPC.reveal, root, path) as Promise<void>,
  revealPath: (path) => ipcRenderer.invoke(FILES_IPC.revealPath, path) as Promise<void>,
  gitStatus: (root) => ipcRenderer.invoke(FILES_IPC.gitStatus, root) as Promise<GitStatus>,
  gitDiff: (root, request?: GitDiffRequest) =>
    ipcRenderer.invoke(FILES_IPC.gitDiff, root, request) as Promise<GitDiff>
}
