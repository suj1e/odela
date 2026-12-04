import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rmdir,
  stat,
  unlink,
  writeFile
} from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { homedir } from 'node:os'
import {
  FILES_SEARCH_LIMIT,
  imageMimeType,
  type FileContent,
  type FileDocumentKind,
  type FileEntry,
  type FileDocument,
  type FileImage,
  type FileMetadata,
  type GitDiff,
  type GitDiffRequest,
  type GitStatus
} from '../../shared/files'
import { readGitDiff, readGitStatus } from './git'

const MAX_READ_BYTES = 2 * 1024 * 1024
const MAX_WRITE_BYTES = 5 * 1024 * 1024
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_BINARY_BYTES = 64 * 1024 * 1024
const MAX_SEARCH_RESULTS = FILES_SEARCH_LIMIT
const MAX_SEARCH_ENTRIES = 10000
const HIDDEN: Record<string, true> = {
  '.git': true,
  node_modules: true,
  build: true,
  out: true,
  dist: true,
  '.DS_Store': true
}

export class FilesService {
  #roots = new Set<string>()

  setRoots(roots: string[]): void {
    this.#roots = new Set(roots.filter(Boolean).map((root) => resolve(root)))
  }

  ensureRoot(root: string): void {
    if (root) this.#roots.add(resolve(root))
  }

  async list(root: string, path: string): Promise<FileEntry[]> {
    const base = await this.#allowedRoot(root)
    const target = await this.#safePath(base, path)

    const entries = await readdir(target, { withFileTypes: true })
    const visible = entries.filter((entry) => !HIDDEN[entry.name])
    const mapped = await Promise.all(
      visible.map(async (entry): Promise<FileEntry> => {
        const child = join(target, entry.name)
        const relativePath = this.#relativePath(base, child)
        let type: 'file' | 'directory' = entry.isDirectory() ? 'directory' : 'file'
        let size: number | undefined
        let modifiedAt: number | undefined
        try {
          const info = await stat(child)
          type = info.isDirectory() ? 'directory' : 'file'
          size = info.isFile() ? info.size : undefined
          modifiedAt = info.mtimeMs
        } catch {
          // Broken symlinks and races: show the entry without metadata.
        }
        return {
          name: entry.name,
          path: relativePath,
          type,
          ...(size === undefined ? {} : { size }),
          ...(modifiedAt === undefined ? {} : { modifiedAt })
        }
      })
    )

    return mapped.sort((left, right) => {
      if (left.type !== right.type) return left.type === 'directory' ? -1 : 1
      return left.name.localeCompare(right.name)
    })
  }

  async resolveDocument(cwd: string, path: string): Promise<string> {
    const target = await this.#documentPath(cwd, path)
    const info = await stat(target)
    if (!info.isFile()) throw new Error('not a file')
    return target
  }

  async openDocument(path: string): Promise<FileDocument> {
    const target = await this.#documentPath('', path)
    const info = await stat(target)
    if (!info.isFile()) throw new Error('not a file')

    const metadata: FileMetadata = {
      path: target,
      name: basename(target),
      type: 'file',
      size: info.size,
      modifiedAt: info.mtimeMs,
      createdAt: info.birthtimeMs
    }

    const extension = target.slice(target.lastIndexOf('.')).toLowerCase()
    const mime = imageMimeType(target)
    if (mime) {
      if (info.size > MAX_IMAGE_BYTES) throw new Error('image is too large to preview')
      const data = await readFile(target)
      return {
        ...metadata,
        kind: 'image',
        image: {
          path: target,
          mime,
          dataUrl: `data:${mime};base64,${data.toString('base64')}`
        }
      }
    }

    if (extension === '.pdf' || extension === '.docx' || extension === '.docm') {
      if (info.size > MAX_BINARY_BYTES) throw new Error('file is too large to open')
      const data = await readFile(target)
      const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
      const kind: FileDocumentKind = extension === '.pdf' ? 'pdf' : 'docx'
      return { ...metadata, kind, bytes }
    }

    if (info.size > MAX_READ_BYTES) throw new Error('file is too large to open')
    const data = await readFile(target)
    const content = data.toString('utf8')
    if (content.includes('\0')) {
      if (info.size > MAX_BINARY_BYTES) throw new Error('file is too large to open')
      const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
      return { ...metadata, kind: 'unsupported', bytes }
    }
    return { ...metadata, kind: 'text', content }
  }

  async writeDocument(path: string, content: string): Promise<void> {
    if (Buffer.byteLength(content) > MAX_WRITE_BYTES) throw new Error('file is too large to save')
    const target = await this.#documentPath('', path)
    const info = await stat(target)
    if (!info.isFile()) throw new Error('not a file')
    await writeFile(target, content, 'utf8')
  }

  async read(root: string, path: string): Promise<FileContent> {
    const base = await this.#allowedRoot(root)
    const target = await this.#safePath(base, path)
    const info = await stat(target)
    if (!info.isFile()) throw new Error('not a file')
    if (info.size > MAX_READ_BYTES) throw new Error('file is too large to open')

    const content = await readFile(target, 'utf8')
    if (content.includes('\0')) throw new Error('binary files are not supported')
    return { path, content }
  }

  async write(root: string, path: string, content: string): Promise<void> {
    const base = await this.#allowedRoot(root)
    if (Buffer.byteLength(content) > MAX_WRITE_BYTES) throw new Error('file is too large to save')

    const target = await this.#safePath(base, path, true)
    await writeFile(target, content, 'utf8')
  }

  async readImage(root: string, path: string): Promise<FileImage> {
    const mime = imageMimeType(path)
    if (!mime) throw new Error('unsupported image type')
    const base = await this.#allowedRoot(root)
    const target = await this.#safePath(base, path)
    const info = await stat(target)
    if (!info.isFile()) throw new Error('not a file')
    if (info.size > MAX_IMAGE_BYTES) throw new Error('image is too large to preview')

    const data = await readFile(target)
    return {
      path,
      mime,
      dataUrl: `data:${mime};base64,${data.toString('base64')}`
    }
  }

  async metadata(root: string, path: string): Promise<FileMetadata> {
    const base = await this.#allowedRoot(root)
    const lexical = this.#resolvePath(base, path)
    const target = lexical === base ? base : await this.#entryPath(base, path)
    const info = await lstat(target)

    return {
      path: this.#relativePath(base, target) || '.',
      name: basename(target) || basename(base),
      type: info.isSymbolicLink() ? 'symlink' : info.isDirectory() ? 'directory' : 'file',
      size: info.size,
      modifiedAt: info.mtimeMs,
      createdAt: info.birthtimeMs
    }
  }

  async createFile(root: string, path: string): Promise<void> {
    const base = await this.#allowedRoot(root)
    const target = await this.#safePath(base, path, true)
    await writeFile(target, '', { encoding: 'utf8', flag: 'wx' })
  }

  async createDirectory(root: string, path: string): Promise<void> {
    const base = await this.#allowedRoot(root)
    const target = await this.#safePath(base, path, true)
    await mkdir(target)
  }

  async rename(root: string, from: string, to: string): Promise<void> {
    const base = await this.#allowedRoot(root)
    const source = await this.#entryPath(base, from)
    const target = await this.#safePath(base, to, true)

    const existing = await lstat(target).catch(() => null)
    if (existing) throw new Error('destination already exists')

    await rename(source, target)
  }

  async remove(root: string, path: string): Promise<void> {
    const base = await this.#allowedRoot(root)
    const target = await this.#entryPath(base, path)
    const info = await lstat(target)
    if (info.isDirectory()) await rmdir(target)
    else await unlink(target)
  }

  async search(root: string, query: string): Promise<FileEntry[]> {
    const base = await this.#allowedRoot(root)
    const needle = query.trim().toLocaleLowerCase()
    if (!needle) return []

    const results: FileEntry[] = []
    const queue: string[] = ['']
    let visited = 0

    while (queue.length > 0 && results.length < MAX_SEARCH_RESULTS && visited < MAX_SEARCH_ENTRIES) {
      const directory = queue.shift() ?? ''
      const target = join(base, ...directory.split('/').filter(Boolean))
      let entries
      try {
        entries = await readdir(target, { withFileTypes: true })
      } catch {
        continue
      }

      for (const entry of entries) {
        if (visited >= MAX_SEARCH_ENTRIES || results.length >= MAX_SEARCH_RESULTS) break
        visited += 1
        if (HIDDEN[entry.name] || entry.isSymbolicLink()) continue

        const path = directory ? `${directory}/${entry.name}` : entry.name
        if (entry.isDirectory()) queue.push(path)
        if (!path.toLocaleLowerCase().includes(needle)) continue

        if (entry.isDirectory()) {
          results.push({ name: entry.name, path, type: 'directory' })
          continue
        }
        if (!entry.isFile()) continue

        const info = await stat(join(target, entry.name)).catch(() => null)
        results.push({
          name: entry.name,
          path,
          type: 'file',
          ...(info ? { size: info.size, modifiedAt: info.mtimeMs } : {})
        })
      }
    }

    return results.sort((left, right) => {
      if (left.type !== right.type) return left.type === 'directory' ? -1 : 1
      return left.path.localeCompare(right.path)
    })
  }

  /** Resolve a workspace-relative path for Electron's reveal action. */
  async absolutePath(root: string, path: string): Promise<string> {
    const base = await this.#allowedRoot(root)
    return path ? this.#safePath(base, path) : base
  }

  async gitStatus(root: string): Promise<GitStatus> {
    const base = await this.#allowedRoot(root)
    return readGitStatus(base)
  }

  async gitDiff(root: string, request: GitDiffRequest = {}): Promise<GitDiff> {
    const base = await this.#allowedRoot(root)
    let path: string | undefined

    if (request.path) {
      // Untracked diffs read the file, so it must exist. Tracked diffs must
      // accept deleted paths, but still reject symlink escapes.
      const target = await this.#safePath(base, request.path, request.untracked !== true)
      path = this.#relativePath(base, target) || undefined
    }

    return readGitDiff(base, { ...request, path })
  }

  async #documentPath(cwd: string, path: string): Promise<string> {
    if (!path || path.includes('\0')) throw new Error('invalid path')
    let value = path
    if (value === '~' || value.startsWith('~/') || value.startsWith('~\\')) {
      value = join(homedir(), value.slice(2))
    }
    return realpath(resolve(cwd || process.cwd(), value))
  }

  async #allowedRoot(root: string): Promise<string> {
    if (!this.#roots.has(resolve(root))) throw new Error('workspace is not allowed')
    return realpath(root)
  }

  /** Lexical containment check. Does not follow symlinks. */
  #resolvePath(base: string, path: string): string {
    if (path.includes('\0')) throw new Error('invalid path')
    const target = resolve(base, path)
    const rel = relative(base, target)
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      throw new Error('path escapes workspace')
    }
    return target
  }

  /** Resolve `path` inside `base`, rejecting `..` and symlink escapes. */
  async #safePath(base: string, path: string, allowMissing = false): Promise<string> {
    const lexical = this.#resolvePath(base, path)

    let real: string | null = null
    try {
      real = await realpath(lexical)
    } catch {
      // A dangling symlink still "exists"; writing through it could create a
      // file outside the workspace, so only genuinely missing paths may pass.
      const link = await lstat(lexical).catch(() => null)
      if (link && !allowMissing) throw new Error('path does not exist')
      if (link) throw new Error('path is not accessible')
    }

    if (real !== null) {
      if (!this.#contains(base, real)) throw new Error('path escapes workspace')
      return real
    }

    if (!allowMissing) throw new Error('path does not exist')

    // The immediate parent may also be gone (deleted directories). Verify the
    // nearest existing ancestor instead of giving up, so symlinked parents
    // still cannot smuggle the path outside the workspace.
    let ancestor = dirname(lexical)
    let ancestorReal: string | null = null
    while (ancestorReal === null) {
      ancestorReal = await realpath(ancestor).catch(() => null)
      if (ancestorReal !== null) break
      const parent = dirname(ancestor)
      if (parent === ancestor) throw new Error('path does not exist')
      ancestor = parent
    }
    if (!this.#contains(base, ancestorReal)) throw new Error('path escapes workspace')
    return join(ancestorReal, relative(ancestor, lexical))
  }

  /**
   * Resolve an existing entry for rename/remove. Returns the path of the entry
   * itself (the symlink, not its target) after validating that both the entry
   * and its parent stay inside the workspace.
   */
  async #entryPath(base: string, path: string): Promise<string> {
    const lexical = this.#resolvePath(base, path)
    if (lexical === base) throw new Error('cannot modify the workspace root')

    const parent = await realpath(dirname(lexical)).catch(() => null)
    if (!parent) throw new Error('path does not exist')
    if (!this.#contains(base, parent)) throw new Error('path escapes workspace')

    const info = await lstat(lexical).catch(() => null)
    if (!info) throw new Error('path does not exist')
    if (info.isSymbolicLink()) {
      const target = await realpath(lexical).catch(() => null)
      // A dangling link is only ever unlinked/renamed, so the parent check above
      // is enough. A live link must also point inside the workspace.
      if (target && !this.#contains(base, target)) throw new Error('path escapes workspace')
    } else if (!this.#contains(base, await realpath(lexical))) {
      throw new Error('path escapes workspace')
    }

    return join(parent, basename(lexical))
  }

  #contains(base: string, target: string): boolean {
    return target === base || target.startsWith(`${base}${sep}`)
  }

  #relativePath(base: string, target: string): string {
    return relative(base, target).split(sep).join('/')
  }
}
