export interface FileEntry {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
}

export interface FileContent {
  path: string
  content: string
}

export const FILES_IPC = {
  list: 'files:list',
  read: 'files:read',
  write: 'files:write'
} as const
