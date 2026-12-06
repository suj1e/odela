import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import type { PluginManifest, PluginSource } from '../../shared/plugins'

const PREVIEW_TTL_MS = 5 * 60 * 1000

export interface StagedPlugin {
  source: PluginSource
  directory: string
  manifest: PluginManifest
  archiveSha256: string | null
  local: boolean
  temp: string | null
}

interface Entry {
  staged: StagedPlugin
  expiresAt: number
  timer: NodeJS.Timeout
}

/** Holds previewed packages until the user confirms or the preview expires. */
export class PluginStager {
  readonly #entries = new Map<string, Entry>()

  add(staged: StagedPlugin): string {
    const token = randomUUID()
    const timer = setTimeout(() => void this.discard(token), PREVIEW_TTL_MS)
    timer.unref()
    this.#entries.set(token, { staged, expiresAt: Date.now() + PREVIEW_TTL_MS, timer })
    return token
  }

  take(token: string): StagedPlugin {
    const entry = this.#entries.get(token)
    if (!entry || entry.expiresAt < Date.now()) {
      if (entry) void this.discard(token)
      throw new Error('plugin preview expired')
    }
    this.#entries.delete(token)
    clearTimeout(entry.timer)
    return entry.staged
  }

  async discard(token: string): Promise<void> {
    const entry = this.#entries.get(token)
    if (!entry) return
    this.#entries.delete(token)
    clearTimeout(entry.timer)
    if (entry.staged.temp) await rm(entry.staged.temp, { recursive: true, force: true })
  }
}
