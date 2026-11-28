import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { BrowserHistoryEntry } from '../../shared/browser'
import { isWebUrl } from '../../shared/browser'

export const HISTORY_LIMIT = 500
export const HISTORY_MERGE_WINDOW_MS = 60_000
export const DEFAULT_BROWSER_PROFILE = 'persist:odela-browser'

export interface BrowserHistoryFile {
  version: 1
  profiles: Record<string, BrowserHistoryEntry[]>
}

/** Coerces whatever is on disk into a usable shape, dropping malformed entries. */
export function normalizeHistoryFile(value: unknown): BrowserHistoryFile {
  if (!value || typeof value !== 'object') return { version: 1, profiles: {} }
  const candidate = value as { profiles?: unknown }
  if (!candidate.profiles || typeof candidate.profiles !== 'object') {
    return { version: 1, profiles: {} }
  }

  const profiles: Record<string, BrowserHistoryEntry[]> = {}
  for (const [profile, entries] of Object.entries(candidate.profiles as Record<string, unknown>)) {
    if (!Array.isArray(entries)) continue
    const cleaned: BrowserHistoryEntry[] = []
    for (const raw of entries) {
      if (!raw || typeof raw !== 'object') continue
      const entry = raw as { url?: unknown; title?: unknown; visitedAt?: unknown }
      if (typeof entry.url !== 'string' || !isWebUrl(entry.url)) continue

      const visitedAt =
        typeof entry.visitedAt === 'number' && Number.isFinite(entry.visitedAt)
          ? new Date(entry.visitedAt).toISOString()
          : entry.visitedAt
      if (typeof visitedAt !== 'string' || Number.isNaN(Date.parse(visitedAt))) continue

      cleaned.push({
        url: entry.url,
        title: typeof entry.title === 'string' && entry.title ? entry.title : entry.url,
        visitedAt
      })
    }
    profiles[profile] = cleaned.slice(0, HISTORY_LIMIT)
  }
  return { version: 1, profiles }
}

/**
 * Newest-first history with same-URL coalescing: a title update shortly after a
 * navigation replaces the entry instead of appending a duplicate.
 */
export function recordHistoryEntry(
  entries: BrowserHistoryEntry[],
  entry: BrowserHistoryEntry,
  limit = HISTORY_LIMIT
): BrowserHistoryEntry[] {
  if (!isWebUrl(entry.url)) return entries

  const visitedAt = Date.parse(entry.visitedAt)
  const index = entries.findIndex((existing) => {
    if (existing.url !== entry.url) return false
    const existingAt = Date.parse(existing.visitedAt)
    return Math.abs(visitedAt - existingAt) <= HISTORY_MERGE_WINDOW_MS
  })

  if (index === -1) return [entry, ...entries].slice(0, limit)

  const existing = entries[index]
  if (!existing) return [entry, ...entries].slice(0, limit)

  const merged: BrowserHistoryEntry = {
    ...existing,
    title: entry.title || existing.title,
    visitedAt:
      visitedAt >= Date.parse(existing.visitedAt) ? entry.visitedAt : existing.visitedAt
  }
  if (
    index === 0 &&
    merged.title === existing.title &&
    merged.visitedAt === existing.visitedAt
  ) {
    return entries
  }

  return [merged, ...entries.slice(0, index), ...entries.slice(index + 1)].slice(0, limit)
}

export class BrowserHistoryStore {
  readonly #path: string
  #profiles: Record<string, BrowserHistoryEntry[]> = {}
  #ready: Promise<void>
  #writes: Promise<void> = Promise.resolve()

  constructor(path: string) {
    this.#path = path
    this.#ready = this.#load()
  }

  async list(profile = DEFAULT_BROWSER_PROFILE, limit = 200): Promise<BrowserHistoryEntry[]> {
    await this.#ready
    const entries = this.#profiles[profile] ?? []
    return entries.slice(0, Math.max(0, Math.floor(limit))).map((entry) => ({ ...entry }))
  }

  async clear(profile = DEFAULT_BROWSER_PROFILE): Promise<void> {
    await this.#ready
    this.#profiles[profile] = []
    await this.#persist()
  }

  async record(
    url: string,
    title: string,
    profile = DEFAULT_BROWSER_PROFILE,
    now = Date.now()
  ): Promise<void> {
    if (!isWebUrl(url)) return
    await this.#ready

    const entries = this.#profiles[profile] ?? []
    const next = recordHistoryEntry(entries, {
      url,
      title: title.trim() || url,
      visitedAt: new Date(now).toISOString()
    })
    if (next === entries) return

    this.#profiles[profile] = next
    await this.#persist()
  }

  async flush(): Promise<void> {
    await this.#ready
    await this.#writes
  }

  async #load(): Promise<void> {
    try {
      const raw = await readFile(this.#path, 'utf8')
      const parsed = normalizeHistoryFile(JSON.parse(raw) as unknown)
      this.#profiles = parsed.profiles
    } catch {
      this.#profiles = {}
    }
  }

  #persist(): Promise<void> {
    const payload = JSON.stringify({ version: 1, profiles: this.#profiles })
    const path = this.#path
    this.#writes = this.#writes
      .then(async () => {
        await mkdir(dirname(path), { recursive: true })
        const temp = `${path}.${process.pid}.tmp`
        await writeFile(temp, payload, 'utf8')
        await rename(temp, path)
      })
      .catch((error: unknown) => {
        console.warn('[browser] failed to persist history', error)
      })
    return this.#writes
  }
}
