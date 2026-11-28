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

export interface FileMetadata {
  path: string
  name: string
  type: 'file' | 'directory' | 'symlink'
  size: number
  modifiedAt: number
  createdAt: number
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

export interface FilesApi {
  list: (root: string, path: string) => Promise<FileEntry[]>
  read: (root: string, path: string) => Promise<FileContent>
  write: (root: string, path: string, content: string) => Promise<void>
  metadata: (root: string, path: string) => Promise<FileMetadata>
  createFile: (root: string, path: string) => Promise<void>
  createDirectory: (root: string, path: string) => Promise<void>
  rename: (root: string, from: string, to: string) => Promise<void>
  remove: (root: string, path: string) => Promise<void>
  gitStatus: (root: string) => Promise<GitStatus>
  gitDiff: (root: string, request?: GitDiffRequest) => Promise<GitDiff>
}

export const FILES_IPC = {
  list: 'files:list',
  read: 'files:read',
  write: 'files:write',
  metadata: 'files:metadata',
  createFile: 'files:create-file',
  createDirectory: 'files:create-directory',
  rename: 'files:rename',
  remove: 'files:remove',
  gitStatus: 'files:git-status',
  gitDiff: 'files:git-diff'
} as const
