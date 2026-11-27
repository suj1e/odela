import { readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { FileContent, FileEntry } from '../../shared/files'

const MAX_READ_BYTES = 2 * 1024 * 1024
const MAX_WRITE_BYTES = 5 * 1024 * 1024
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
    this.#roots = new Set(roots.map((root) => resolve(root)))
  }

  async list(root: string, path: string): Promise<FileEntry[]> {
    const base = await this.#allowedRoot(root)
    const target = await this.#safePath(base, path)

    const entries = await readdir(target, { withFileTypes: true })
    return entries
      .filter((entry) => !HIDDEN[entry.name])
      .map((entry) => {
        const child = join(target, entry.name)
        return {
          name: entry.name,
          path: relative(base, child).split(sep).join('/'),
          type: entry.isDirectory() ? 'directory' : 'file'
        } satisfies FileEntry
      })
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
        return a.name.localeCompare(b.name)
      })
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

  async #allowedRoot(root: string): Promise<string> {
    if (!this.#roots.has(resolve(root))) throw new Error('workspace is not allowed')
    return realpath(root)
  }

  async #safePath(base: string, path: string, allowMissing = false): Promise<string> {
    const target = resolve(base, path)
    const check = allowMissing ? dirname(target) : target

    let real: string
    try {
      real = await realpath(check)
    } catch {
      throw new Error('path does not exist')
    }

    const rel = relative(base, real)
    if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('path escapes workspace')
    if (allowMissing) return join(real, target.slice(check.length + 1))
    return real
  }
}
