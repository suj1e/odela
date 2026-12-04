import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { x as extractTar } from 'tar'
import type { InstalledPlugin, PluginManifest, PluginSource } from '../../shared/plugins'

interface PluginRecord {
  manifest: PluginManifest
  source: PluginSource
  enabled: boolean
  directory: string
}

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/

function safeRelative(root: string, value: string): string {
  if (!value || isAbsolute(value)) throw new Error('plugin path must be relative')
  const target = resolve(root, value)
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    throw new Error('plugin path escapes its directory')
  }
  return target
}

export class PluginService {
  readonly #root: string
  readonly #records = new Map<string, PluginRecord>()
  readonly #onChanged: () => void
  #loaded = false

  constructor(root: string, onChanged: () => void) {
    this.#root = root
    this.#onChanged = onChanged
  }

  async load(): Promise<void> {
    if (this.#loaded) return
    this.#loaded = true
    await mkdir(this.#root, { recursive: true })
    try {
      const raw = JSON.parse(await readFile(this.#indexPath(), 'utf8')) as PluginRecord[]
      for (const record of raw) {
        if (!record?.manifest?.id || !record.directory) continue
        this.#records.set(record.manifest.id, record)
      }
    } catch {
      // A missing or stale index starts with no external plugins.
    }
  }

  list(): InstalledPlugin[] {
    return [...this.#records.values()].map((record) => this.#installed(record))
  }

  async install(source: string): Promise<InstalledPlugin> {
    await this.load()
    const parsed = this.#parseSource(source)
    const temp = await mkdtemp(join(tmpdir(), 'odela-plugin-'))
    try {
      const archive = join(temp, 'package.tar.gz')
      const url = await this.#resolveArchive(parsed)
      const response = await fetch(url)
      if (!response.ok) throw new Error(`download failed: ${response.status} ${response.statusText}`)
      await writeFile(archive, Buffer.from(await response.arrayBuffer()))

      const extracted = join(temp, 'extracted')
      await mkdir(extracted, { recursive: true })
      await extractTar({
        file: archive,
        cwd: extracted,
        strict: true,
        filter: (path) => {
          const parts = path.split(/[\\/]/)
          return !parts.includes('..') && !isAbsolute(path)
        }
      })
      const root = await this.#pluginRoot(extracted)
      const manifest = await this.#readManifest(root)
      const target = join(this.#root, manifest.id)
      await rm(target, { recursive: true, force: true })
      await cp(root, target, { recursive: true })
      const record: PluginRecord = {
        manifest,
        source: { ...parsed, value: source },
        enabled: true,
        directory: target
      }
      this.#records.set(manifest.id, record)
      await this.#save()
      this.#onChanged()
      return this.#installed(record)
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  }

  async installLocal(directory: string): Promise<InstalledPlugin> {
    await this.load()
    const root = await realpath(directory)
    const manifest = await this.#readManifest(root)
    const record: PluginRecord = {
      manifest,
      source: { kind: 'local', value: root },
      enabled: true,
      directory: root
    }
    this.#records.set(manifest.id, record)
    await this.#save()
    this.#onChanged()
    return this.#installed(record)
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    const record = this.#records.get(id)
    if (!record) throw new Error('plugin not found')
    record.enabled = enabled
    await this.#save()
    this.#onChanged()
  }

  async remove(id: string): Promise<void> {
    const record = this.#records.get(id)
    if (!record) return
    if (record.source.kind !== 'local') {
      await rm(record.directory, { recursive: true, force: true })
    }
    this.#records.delete(id)
    await this.#save()
    this.#onChanged()
  }

  async filePath(id: string, relative: string): Promise<string> {
    await this.load()
    const record = this.#records.get(id)
    if (!record?.enabled) throw new Error('plugin is not enabled')
    const path = safeRelative(record.directory, decodeURIComponent(relative))
    const info = await stat(path)
    if (!info.isFile()) throw new Error('not a plugin file')
    return realpath(path)
  }

  #indexPath(): string {
    return join(this.#root, 'index.json')
  }

  async #save(): Promise<void> {
    await writeFile(this.#indexPath(), JSON.stringify([...this.#records.values()], null, 2))
  }

  #installed(record: PluginRecord): InstalledPlugin {
    const base = `odela-plugin://${record.manifest.id}/`
    return {
      manifest: record.manifest,
      source: record.source,
      enabled: record.enabled,
      directory: record.directory,
      mainUrl: `${base}${record.manifest.main.split(sep).join('/')}`,
      styleUrls: (record.manifest.styles ?? []).map(
        (style) => `${base}${style.split(sep).join('/')}`
      )
    }
  }

  #parseSource(input: string): PluginSource {
    const value = input.trim()
    if (!value) throw new Error('plugin source is empty')

    if (value.startsWith('npm:')) return { kind: 'npm', value: value.slice(4) }
    if (value.startsWith('github:')) return { kind: 'github', value: value.slice(7) }
    if (/^https?:\/\/(www\.)?npmjs\.com\/package\//i.test(value)) {
      return {
        kind: 'npm',
        value: decodeURIComponent(value.split('/package/')[1]!.split(/[?#]/)[0]!)
      }
    }
    if (/^https?:\/\/registry\.npmjs\.org\//i.test(value)) {
      return { kind: 'npm', value: decodeURIComponent(value.slice(value.indexOf('.org/') + 5)) }
    }
    if (/\.(tar\.gz|tgz)(?:[?#].*)?$/i.test(value)) return { kind: 'url', value }
    if (/^https?:\/\/(www\.)?github\.com\//i.test(value)) {
      const url = new URL(value)
      const parts = url.pathname.split('/').filter(Boolean)
      if (parts.length >= 2) {
        const treeRef = parts[2] === 'tree' ? parts[3] : undefined
        const releaseRef = parts[2] === 'releases' && parts[3] === 'tag' ? parts[4] : undefined
        const ref = treeRef ?? releaseRef
        return { kind: 'github', value: `${parts[0]}/${parts[1]}${ref ? `#${ref}` : ''}` }
      }
    }
    throw new Error('Use npm:, github:, a GitHub repository URL, or a .tar.gz URL')
  }

  async #resolveArchive(source: PluginSource): Promise<string> {
    if (source.kind === 'url') return source.value

    if (source.kind === 'npm') {
      const encoded = source.value.startsWith('@')
        ? source.value.replace('/', '%2f')
        : encodeURIComponent(source.value)
      const response = await fetch(`https://registry.npmjs.org/${encoded}`)
      if (!response.ok) throw new Error(`npm lookup failed: ${response.status}`)
      const metadata = (await response.json()) as {
        'dist-tags'?: { latest?: string }
        versions?: Record<string, { dist?: { tarball?: string } }>
      }
      const latest = metadata['dist-tags']?.latest
      const tarball = latest ? metadata.versions?.[latest]?.dist?.tarball : undefined
      if (!tarball) throw new Error('npm package has no tarball')
      return tarball
    }

    if (source.kind === 'github') {
      const [repo, hash] = source.value.split('#')
      const parts = (repo ?? '').split('/')
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error('GitHub source must be owner/repo')
      }
      let ref = hash
      if (!ref) {
        const response = await fetch(`https://api.github.com/repos/${parts[0]}/${parts[1]}`)
        if (!response.ok) throw new Error(`GitHub lookup failed: ${response.status}`)
        const metadata = (await response.json()) as { default_branch?: string }
        ref = metadata.default_branch ?? 'main'
      }
      return `https://codeload.github.com/${parts[0]}/${parts[1]}/tar.gz/${encodeURIComponent(ref)}`
    }

    throw new Error('unsupported plugin source')
  }

  async #pluginRoot(root: string): Promise<string> {
    if (await this.#hasManifest(root)) return root
    const entries = await readdir(root, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const candidate = join(root, entry.name)
      if (await this.#hasManifest(candidate)) return candidate
    }
    throw new Error('plugin.json was not found in the package')
  }

  async #hasManifest(root: string): Promise<boolean> {
    try {
      await stat(join(root, 'plugin.json'))
      return true
    } catch {
      return false
    }
  }

  async #readManifest(root: string): Promise<PluginManifest> {
    const value = JSON.parse(await readFile(join(root, 'plugin.json'), 'utf8')) as PluginManifest
    if (!value || typeof value !== 'object') throw new Error('invalid plugin.json')
    if (!ID_PATTERN.test(value.id)) throw new Error('invalid plugin id')
    if (value.apiVersion !== 1) throw new Error(`unsupported plugin apiVersion: ${value.apiVersion}`)
    if (typeof value.main !== 'string' || !value.main) throw new Error('plugin main is required')
    safeRelative(root, value.main)
    await stat(safeRelative(root, value.main))
    if (value.styles) {
      for (const style of value.styles) {
        safeRelative(root, style)
        await stat(safeRelative(root, style))
      }
    }
    return value
  }
}
