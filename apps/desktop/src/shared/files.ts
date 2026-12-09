export interface FileEntry {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  modifiedAt?: number
}

export interface FileContent {
  path: string
  content: string
}

export interface FileImage {
  path: string
  mime: string
  dataUrl: string
}

export const IMAGE_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml'
}

export function imageMimeType(path: string): string | null {
  const lower = path.toLowerCase()
  const dot = lower.lastIndexOf('.')
  return dot === -1 ? null : (IMAGE_MIME_TYPES[lower.slice(dot)] ?? null)
}

export interface FileMetadata {
  path: string
  name: string
  type: 'file' | 'directory' | 'symlink'
  size: number
  modifiedAt: number
  createdAt: number
}

export type FileDocumentKind = 'text' | 'image' | 'pdf' | 'docx' | 'unsupported'

export interface FileDocument extends FileMetadata {
  kind: FileDocumentKind
  content?: string
  bytes?: ArrayBuffer
  image?: FileImage
}

export type GitChangeKind =
  | 'modified'
  | 'added'
  | 'deleted'
  | 'renamed'
  | 'copied'
  | 'type-changed'
  | 'untracked'
  | 'conflicted'

export interface GitFileStatus {
  /** Path relative to the workspace root, always with `/` separators. */
  path: string
  /** Previous path for renames/copies, relative to the workspace root. */
  origPath?: string
  /** Single index (staged) status letter, `.` when unchanged. */
  index: string
  /** Single worktree (unstaged) status letter, `.` when unchanged. */
  worktree: string
  kind: GitChangeKind
  staged: boolean
  unstaged: boolean
  untracked: boolean
}

export interface GitStatus {
  isRepo: boolean
  branch: string | null
  detached: boolean
  /** Repository has no commits yet. */
  initial: boolean
  ahead: number
  behind: number
  files: GitFileStatus[]
}

export interface GitDiffRequest {
  /** Path relative to the workspace root. Omit for the whole workspace. */
  path?: string
  /** Diff the index against HEAD instead of the working tree against HEAD. */
  staged?: boolean
  /** Generate a new-file diff for an untracked path. */
  untracked?: boolean
}

export interface GitDiff {
  path: string | null
  staged: boolean
  text: string
  truncated: boolean
  untracked: boolean
}

export const FILES_SEARCH_LIMIT = 200

export interface FilesApi {
  /** Resolve the OS path of a File from a drop or file input; empty when unavailable. */
  getPathForFile: (file: unknown) => string
  resolveDocument: (cwd: string, path: string) => Promise<string>
  openDocument: (path: string) => Promise<FileDocument>
  writeDocument: (path: string, content: string) => Promise<void>
  list: (root: string, path: string) => Promise<FileEntry[]>
  read: (root: string, path: string) => Promise<FileContent>
  write: (root: string, path: string, content: string) => Promise<void>
  metadata: (root: string, path: string) => Promise<FileMetadata>
  readImage: (root: string, path: string) => Promise<FileImage>
  openExternal: (url: string) => Promise<void>
  openPath: (path: string) => Promise<void>
  createFile: (root: string, path: string) => Promise<void>
  createDirectory: (root: string, path: string) => Promise<void>
  rename: (root: string, from: string, to: string) => Promise<void>
  remove: (root: string, path: string) => Promise<void>
  search: (root: string, query: string) => Promise<FileEntry[]>
  reveal: (root: string, path: string) => Promise<void>
  revealPath: (path: string) => Promise<void>
  gitStatus: (root: string) => Promise<GitStatus>
  gitDiff: (root: string, request?: GitDiffRequest) => Promise<GitDiff>
}

export const FILES_IPC = {
  resolveDocument: 'files:resolve-document',
  openDocument: 'files:open-document',
  writeDocument: 'files:write-document',
  list: 'files:list',
  read: 'files:read',
  write: 'files:write',
  metadata: 'files:metadata',
  readImage: 'files:read-image',
  openExternal: 'files:open-external',
  openPath: 'files:open-path',
  createFile: 'files:create-file',
  createDirectory: 'files:create-directory',
  rename: 'files:rename',
  remove: 'files:remove',
  search: 'files:search',
  reveal: 'files:reveal',
  revealPath: 'files:reveal-path',
  gitStatus: 'files:git-status',
  gitDiff: 'files:git-diff'
} as const
