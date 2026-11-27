import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { BrowserHistoryEntry } from '../../shared/browser'
import {
  BrowserHistoryStore,
  DEFAULT_BROWSER_PROFILE,
  normalizeHistoryFile,
  recordHistoryEntry
} from './history'

const cleanups: Array<() => Promise<void>> = []

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

function entry(url: string, visitedAt: number, title = url): BrowserHistoryEntry {
  return { url, title, visitedAt: new Date(visitedAt).toISOString() }
}

describe('recordHistoryEntry', () => {
  it('prepends newest entries', () => {
    const next = recordHistoryEntry([], entry('https://a.test', 1_000))
    const withNewer = recordHistoryEntry(next, entry('https://b.test', 2_000))
    expect(withNewer.map((item) => item.url)).toEqual(['https://b.test', 'https://a.test'])
  })

  it('coalesces a same-url title update instead of duplicating', () => {
    const first = recordHistoryEntry([], entry('https://a.test', 1_000))
    const updated = recordHistoryEntry(first, {
      ...entry('https://a.test', 1_500),
      title: 'A title'
    })

    expect(updated).toHaveLength(1)
    expect(updated[0]?.title).toBe('A title')
    expect(updated[0]?.visitedAt).toBe(entry('https://a.test', 1_500).visitedAt)
  })

  it('keeps separate entries when visits are far apart', () => {
    const first = recordHistoryEntry([], entry('https://a.test', 0))
    const later = recordHistoryEntry(first, entry('https://a.test', 10 * 60_000))
    expect(later).toHaveLength(2)
  })

  it('ignores non-web urls', () => {
    const entries = [entry('https://a.test', 1_000)]
    expect(recordHistoryEntry(entries, entry('file:///etc/passwd', 2_000))).toBe(entries)
    expect(recordHistoryEntry(entries, entry('about:blank', 2_000))).toBe(entries)
  })

  it('caps history length', () => {
    let entries: BrowserHistoryEntry[] = []
    for (let index = 0; index < 5; index += 1) {
      entries = recordHistoryEntry(entries, entry(`https://site${index}.test`, index * 1_000), 3)
    }
    expect(entries).toHaveLength(3)
    expect(entries[0]?.url).toBe('https://site4.test')
  })
})

describe('normalizeHistoryFile', () => {
  it('drops malformed and non-web entries', () => {
    const normalized = normalizeHistoryFile({
      version: 1,
      profiles: {
        [DEFAULT_BROWSER_PROFILE]: [
          { url: 'https://a.test', title: 'A', visitedAt: '2026-01-01T00:00:00.000Z' },
          { url: 'javascript:alert(1)', title: 'bad', visitedAt: '2026-01-01T00:00:00.000Z' },
          { url: 'https://missing-time.test' },
          { url: 'https://bad-time.test', title: 'bad', visitedAt: 'not-a-date' },
          null
        ]
      }
    })

    const entries = normalized.profiles[DEFAULT_BROWSER_PROFILE] ?? []
    expect(entries).toHaveLength(1)
    expect(entries[0]).toEqual({
      url: 'https://a.test',
      title: 'A',
      visitedAt: '2026-01-01T00:00:00.000Z'
    })
  })

  it('migrates the legacy numeric timestamp form', () => {
    const normalized = normalizeHistoryFile({
      profiles: { profile: [{ url: 'https://a.test', title: 'A', visitedAt: 0 }] }
    })
    expect(normalized.profiles.profile?.[0]?.visitedAt).toBe('1970-01-01T00:00:00.000Z')

    const invalid = normalizeHistoryFile({
      profiles: { profile: [{ url: 'https://b.test', title: 'B', visitedAt: Number.NaN }] }
    })
    expect(invalid.profiles.profile).toEqual([])
  })

  it('tolerates garbage', () => {
    expect(normalizeHistoryFile(null).profiles).toEqual({})
    expect(normalizeHistoryFile({ profiles: [] }).profiles).toEqual({})
  })
})

describe('BrowserHistoryStore', () => {
  it('persists per-profile history and reloads it', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'odela-history-test-'))
    cleanups.push(() => rm(directory, { recursive: true, force: true }))
    const path = join(directory, 'browser', 'history.json')

    const store = new BrowserHistoryStore(path)
    await store.record('https://example.test', 'Example', 'profile-a', 1_000)
    await store.record('https://example.test/page', 'Page', 'profile-b', 2_000)
    await store.clear('profile-b')

    expect(await store.list('profile-a')).toHaveLength(1)
    expect(await store.list('profile-b')).toHaveLength(0)

    const raw = JSON.parse(await readFile(path, 'utf8')) as {
      profiles: Record<string, unknown[]>
    }
    expect(raw.profiles['profile-a']).toHaveLength(1)

    const reloaded = new BrowserHistoryStore(path)
    expect((await reloaded.list('profile-a'))[0]?.url).toBe('https://example.test')
  })

  it('ignores navigation that is not http(s)', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'odela-history-test-'))
    cleanups.push(() => rm(directory, { recursive: true, force: true }))

    const store = new BrowserHistoryStore(join(directory, 'history.json'))
    await store.record('file:///etc/passwd', 'nope')
    expect(await store.list()).toEqual([])
  })

  it('trims list output to the requested limit', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'odela-history-test-'))
    cleanups.push(() => rm(directory, { recursive: true, force: true }))

    const store = new BrowserHistoryStore(join(directory, 'history.json'))
    for (let index = 0; index < 3; index += 1) {
      await store.record(`https://site${index}.test`, `Site ${index}`, DEFAULT_BROWSER_PROFILE, index)
    }
    const entries = await store.list(DEFAULT_BROWSER_PROFILE, 2)
    expect(entries).toHaveLength(2)
    expect(entries[0]?.visitedAt).toBe(new Date(2).toISOString())
  })
})
