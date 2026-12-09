import { createHash, randomUUID } from 'node:crypto'
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { InstalledPlugin, PluginPreview, PluginSource } from '../../shared/plugins'
import { extractPluginArchive, readArchiveResponse } from './archive'
import { findPluginRoot, readPluginManifest } from './manifest'
import { isInside, resolveInside } from './paths'
import type { PluginRecord, RollbackRecord } from './records'
import { installedView } from './records'
import { backupRecord, rollbackRecord } from './rollback'
import { parsePluginSource, resolveArchive } from './source'
import { PluginStager, type StagedPlugin } from './staging'
import { assertMinAppVersion, minAppBlock } from './version'

export class PluginService {
  readonly #root: string
  readonly #appVersion: string
  readonly #onChanged: () => void
  readonly #records = new Map<string, PluginRecord>()
  readonly #stager = new PluginStager()
  #loading: Promise<void> | null = null
  #loaded = false

  constructor(root: string, onChanged: () => void, appVersion: string) {
    this.#root = root
    this.#onChanged = onChanged
    this.#appVersion = appVersion
  }

  load(): Promise<void> {
    if (this.#loaded) return Promise.resolve()
    this.#loading ??= this.#loadIndex()
    return this.#loading
  }

  async #loadIndex(): Promise<void> {
    try {
      await mkdir(this.#root, { recursive: true })
      try {
        const raw = JSON.parse(await readFile(this.#indexPath(), 'utf8')) as Partial<PluginRecord>[]
        for (const record of raw) {
          if (!record?.manifest?.id || !record.directory) continue
          this.#records.set(record.manifest.id, {
            manifest: record.manifest,
            source: record.source ?? { kind: 'local', value: record.directory },
            enabled: record.enabled ?? true,
            directory: record.directory,
            archiveSha256: record.archiveSha256 ?? null,
            rollback: record.rollback ?? null
          })
        }
      } catch {
        // A missing or stale index starts with no external plugins.
      }
      this.#loaded = true
    } finally {
      this.#loading = null
    }
  }

  async list(): Promise<InstalledPlugin[]> {
    await this.load()
    return [...this.#records.values()].map((record) => installedView(record, this.#appVersion))
  }

  async preview(source: string): Promise<PluginPreview> {
    await this.load()
    const parsed = parsePluginSource(source)
    const temp = await mkdtemp(join(tmpdir(), 'odela-plugin-'))
    try {
      const archive = join(temp, 'package.tar.gz')
      const url = await resolveArchive(parsed)
      const response = await fetch(url)
      if (!response.ok) throw new Error(`download failed: ${response.status} ${response.statusText}`)
      const data = await readArchiveResponse(response)
      const archiveSha256 = createHash('sha256').update(data).digest('hex')
      await writeFile(archive, data)

      const extracted = join(temp, 'extracted')
      await extractPluginArchive(archive, extracted)
      const root = await findPluginRoot(extracted)
      const manifest = await readPluginManifest(root)
      assertMinAppVersion(manifest, this.#appVersion)
      const token = this.#stager.add({
        source: { ...parsed, value: source },
        directory: root,
        manifest,
        archiveSha256,
        local: false,
        temp
      })
      return { token, source: { ...parsed, value: source }, local: false, manifest, archiveSha256 }
    } catch (error) {
      await rm(temp, { recursive: true, force: true })
      throw error
    }
  }

  async previewLocal(directory: string): Promise<PluginPreview> {
    await this.load()
    const root = await realpath(directory)
    const manifest = await readPluginManifest(root)
    assertMinAppVersion(manifest, this.#appVersion)
    const source: PluginSource = { kind: 'local', value: root }
    const token = this.#stager.add({
      source,
      directory: root,
      manifest,
      archiveSha256: null,
      local: true,
      temp: null
    })
    return { token, source, local: true, manifest, archiveSha256: null }
  }

  async installPreview(token: string): Promise<InstalledPlugin> {
    await this.load()
    const staged = this.#stager.take(token)
    try {
      return staged.local ? await this.#installLocal(staged) : await this.#installRemote(staged)
    } finally {
      if (staged.temp) await rm(staged.temp, { recursive: true, force: true })
    }
  }

  async discardPreview(token: string): Promise<void> {
    await this.#stager.discard(token)
  }

  async install(source: string): Promise<InstalledPlugin> {
    const preview = await this.preview(source)
    return this.installPreview(preview.token)
  }

  async installLocal(directory: string): Promise<InstalledPlugin> {
    const preview = await this.previewLocal(directory)
    return this.installPreview(preview.token)
  }

  async update(id: string): Promise<InstalledPlugin> {
    await this.load()
    const record = this.#records.get(id)
    if (!record) throw new Error('plugin not found')
    if (record.source.kind === 'local') {
      throw new Error('local plugins are updated from their folder')
    }
    const preview = await this.preview(record.source.value)
    if (preview.manifest.id !== id) {
      await this.discardPreview(preview.token)
      throw new Error('plugin source now installs a different plugin id')
    }
    return this.installPreview(preview.token)
  }

  async rollback(id: string): Promise<InstalledPlugin> {
    await this.load()
    const record = this.#records.get(id)
    if (!record?.rollback) throw new Error('no rollback is available')
    const blocked = minAppBlock(record.rollback.manifest, this.#appVersion)
    if (blocked) throw new Error(blocked)
    const next = await rollbackRecord(this.#root, record)
    this.#records.set(id, next)
    try {
      await this.#save()
      this.#onChanged()
      return installedView(next, this.#appVersion)
    } catch (error) {
      this.#records.set(id, record)
      throw error
    }
  }

  async #installRemote(staged: StagedPlugin): Promise<InstalledPlugin> {
    const manifest = staged.manifest
    const previous = this.#records.get(manifest.id)
    const target = join(this.#root, manifest.id)
    const incoming = join(this.#root, `.incoming-${manifest.id}-${randomUUID()}`)
    let rollback: RollbackRecord | null = null
    try {
      await cp(staged.directory, incoming, { recursive: true })
      rollback = await backupRecord(this.#root, previous)
      await rm(target, { recursive: true, force: true })
      await rename(incoming, target)
      const record: PluginRecord = {
        manifest,
        source: staged.source,
        enabled: previous?.enabled ?? true,
        directory: target,
        archiveSha256: staged.archiveSha256,
        rollback
      }
      this.#records.set(manifest.id, record)
      await this.#save()
      this.#onChanged()
      return installedView(record, this.#appVersion)
    } catch (error) {
      await rm(incoming, { recursive: true, force: true }).catch(() => undefined)
      if (rollback) {
        await rm(target, { recursive: true, force: true }).catch(() => undefined)
        await rename(rollback.directory, target).catch(() => undefined)
      }
      if (previous) this.#records.set(manifest.id, previous)
      else this.#records.delete(manifest.id)
      throw error
    }
  }

  async #installLocal(staged: StagedPlugin): Promise<InstalledPlugin> {
    const manifest = await readPluginManifest(staged.directory)
    if (manifest.id !== staged.manifest.id) {
      throw new Error('plugin manifest changed after preview')
    }
    assertMinAppVersion(manifest, this.#appVersion)
    const previous = this.#records.get(manifest.id)
    let rollback: RollbackRecord | null = null
    try {
      rollback = await backupRecord(this.#root, previous)
      const record: PluginRecord = {
        manifest,
        source: { kind: 'local', value: staged.directory },
        enabled: previous?.enabled ?? true,
        directory: staged.directory,
        archiveSha256: null,
        rollback
      }
      this.#records.set(manifest.id, record)
      await this.#save()
      this.#onChanged()
      return installedView(record, this.#appVersion)
    } catch (error) {
      if (rollback) await rename(rollback.directory, previous!.directory).catch(() => undefined)
      if (previous) this.#records.set(manifest.id, previous)
      else this.#records.delete(manifest.id)
      throw error
    }
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    await this.load()
    const record = this.#records.get(id)
    if (!record) throw new Error('plugin not found')
    if (enabled) {
      const blocked = minAppBlock(record.manifest, this.#appVersion)
      if (blocked) throw new Error(blocked)
    }
    record.enabled = enabled
    await this.#save()
    this.#onChanged()
  }

  async remove(id: string): Promise<void> {
    await this.load()
    const record = this.#records.get(id)
    if (!record) return
    if (record.source.kind !== 'local' && isInside(this.#root, record.directory)) {
      await rm(record.directory, { recursive: true, force: true })
    }
    if (record.rollback && isInside(this.#root, record.rollback.directory)) {
      await rm(record.rollback.directory, { recursive: true, force: true }).catch(() => undefined)
    }
    this.#records.delete(id)
    await this.#save()
    this.#onChanged()
  }

  async filePath(id: string, relative: string): Promise<string> {
    await this.load()
    const record = this.#records.get(id)
    if (!record) throw new Error('plugin not found')
    const relativePath = decodeURIComponent(relative)
    const isIcon = record.manifest.icon
      ? relativePath.replaceAll('\\', '/') === record.manifest.icon.replaceAll('\\', '/')
      : false
    if (!record.enabled && !isIcon) throw new Error('plugin is not enabled')
    const path = resolveInside(record.directory, relativePath)
    const info = await stat(path)
    if (!info.isFile()) throw new Error('not a plugin file')
    const realRoot = await realpath(record.directory)
    const realPath = await realpath(path)
    if (!isInside(realRoot, realPath)) throw new Error('plugin path escapes its directory')
    return realPath
  }

  #indexPath(): string {
    return join(this.#root, 'index.json')
  }

  async #save(): Promise<void> {
    await writeFile(this.#indexPath(), JSON.stringify([...this.#records.values()], null, 2))
  }
}
