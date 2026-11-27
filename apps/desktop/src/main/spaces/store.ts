import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve } from 'node:path'
import type { CreateSpaceInput, Space, UpdateSpaceInput } from '../../shared/spaces'
import { isSpaceHarness, normalizeSpaceFolder } from '../../shared/spaces'

const FILE_VERSION = 1
const MAX_NAME_LENGTH = 80

interface SpacesFile {
  version: number
  spaces: Space[]
}

interface SpacesStoreOptions {
  now?: () => Date
}

/**
 * JSON-backed local space list. Lives under Electron's userData directory and
 * is only mutated from the main process.
 */
export class SpacesStore {
  readonly #file: string
  readonly #now: () => Date
  #spaces: Space[] | null = null
  #queue: Promise<void> = Promise.resolve()

  constructor(filePath: string, options: SpacesStoreOptions = {}) {
    this.#file = filePath
    this.#now = options.now ?? (() => new Date())
  }

  list(): Promise<Space[]> {
    return this.#serialize(async () => (await this.#load()).map((space) => ({ ...space })))
  }

  create(input: CreateSpaceInput): Promise<Space> {
    return this.#serialize(async () => {
      const name = normalizeName(input.name)
      if (!isSpaceHarness(input.harness)) throw new Error('space harness must be omp or pi')
      const folder = await assertFolder(input.folder)

      const spaces = await this.#load()
      const duplicate = spaces.find(
        (space) =>
          space.harness === input.harness &&
          normalizeSpaceFolder(space.folder) === normalizeSpaceFolder(folder)
      )
      if (duplicate) throw new Error('a space for this folder and harness already exists')

      const space: Space = {
        id: randomUUID(),
        name,
        folder,
        harness: input.harness,
        createdAt: this.#now().toISOString(),
        lastSessionId: null
      }
      await this.#save([...spaces, space])
      return { ...space }
    })
  }

  update(id: string, patch: UpdateSpaceInput): Promise<Space> {
    return this.#serialize(async () => {
      if (typeof id !== 'string' || !id) throw new Error('invalid space id')
      if (!patch || typeof patch !== 'object') throw new Error('invalid space update')
      if ('folder' in patch) throw new Error('space folder cannot be changed')

      const spaces = await this.#load()
      const index = spaces.findIndex((space) => space.id === id)
      if (index === -1) throw new Error('space not found')

      const current = spaces[index]
      const next: Space = { ...current }

      if (patch.name !== undefined) next.name = normalizeName(patch.name)
      if (patch.harness !== undefined) {
        if (!isSpaceHarness(patch.harness)) throw new Error('space harness must be omp or pi')
        const duplicate = spaces.find(
          (space) =>
            space.id !== id &&
            space.harness === patch.harness &&
            normalizeSpaceFolder(space.folder) === normalizeSpaceFolder(current.folder)
        )
        if (duplicate) throw new Error('a space for this folder and harness already exists')
        next.harness = patch.harness
      }
      if (patch.lastSessionId !== undefined) {
        if (patch.lastSessionId === null) {
          next.lastSessionId = null
        } else if (typeof patch.lastSessionId === 'string' && patch.lastSessionId.trim()) {
          next.lastSessionId = patch.lastSessionId.trim()
        } else {
          throw new Error('invalid last session id')
        }
      }

      const updated = [...spaces]
      updated[index] = next
      await this.#save(updated)
      return { ...next }
    })
  }

  remove(id: string): Promise<Space[]> {
    return this.#serialize(async () => {
      if (typeof id !== 'string' || !id) throw new Error('invalid space id')
      const spaces = await this.#load()
      const remaining = spaces.filter((space) => space.id !== id)
      if (remaining.length !== spaces.length) await this.#save(remaining)
      return remaining.map((space) => ({ ...space }))
    })
  }

  select(id: string): Promise<Space> {
    return this.#serialize(async () => {
      if (typeof id !== 'string' || !id) throw new Error('invalid space id')
      const spaces = await this.#load()
      const space = spaces.find((candidate) => candidate.id === id)
      if (!space) throw new Error('space not found')
      await assertFolder(space.folder)
      return { ...space }
    })
  }

  #serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task, task)
    this.#queue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  async #load(): Promise<Space[]> {
    if (this.#spaces) return this.#spaces

    let raw: string
    try {
      raw = await readFile(this.#file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      this.#spaces = []
      return this.#spaces
    }

    this.#spaces = parseSpaces(raw)
    return this.#spaces
  }

  async #save(spaces: Space[]): Promise<void> {
    const file: SpacesFile = { version: FILE_VERSION, spaces }
    const payload = `${JSON.stringify(file, null, 2)}\n`
    const temporary = `${this.#file}.${process.pid}.${randomUUID()}.tmp`

    await mkdir(dirname(this.#file), { recursive: true })
    try {
      await writeFile(temporary, payload, { encoding: 'utf8', mode: 0o600 })
      await rename(temporary, this.#file)
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined)
      throw error
    }
    this.#spaces = spaces
  }
}

function normalizeName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('space name is required')
  const name = value.trim()
  if (!name) throw new Error('space name is required')
  if (name.length > MAX_NAME_LENGTH) {
    throw new Error(`space name must be at most ${MAX_NAME_LENGTH} characters`)
  }
  return name
}

async function assertFolder(folder: unknown): Promise<string> {
  if (typeof folder !== 'string' || !folder.trim() || !isAbsolute(folder)) {
    throw new Error('space folder must be an absolute path')
  }
  const resolved = resolve(folder)
  let info
  try {
    info = await stat(resolved)
  } catch {
    throw new Error('space folder does not exist')
  }
  if (!info.isDirectory()) throw new Error('space folder is not a directory')
  return resolved
}

function parseSpaces(raw: string): Space[] {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (typeof data !== 'object' || data === null || !('spaces' in data)) return []
  const entries = data.spaces
  if (!Array.isArray(entries)) return []

  const spaces: Space[] = []
  const ids = new Set<string>()
  const bindings = new Set<string>()
  for (const entry of entries) {
    if (typeof entry !== 'object' || entry === null) continue
    if (!('id' in entry) || typeof entry.id !== 'string' || !entry.id) continue
    if (ids.has(entry.id)) continue
    if (!('name' in entry) || typeof entry.name !== 'string' || !entry.name.trim()) continue
    if (
      !('folder' in entry) ||
      typeof entry.folder !== 'string' ||
      !entry.folder.trim() ||
      !isAbsolute(entry.folder)
    ) {
      continue
    }
    if (!('harness' in entry) || !isSpaceHarness(entry.harness)) continue
    if (
      !('createdAt' in entry) ||
      typeof entry.createdAt !== 'string' ||
      Number.isNaN(Date.parse(entry.createdAt))
    ) {
      continue
    }

    const binding = `${normalizeSpaceFolder(entry.folder)}\0${entry.harness}`
    if (bindings.has(binding)) continue
    const lastSessionId =
      'lastSessionId' in entry &&
      typeof entry.lastSessionId === 'string' &&
      entry.lastSessionId.trim()
        ? entry.lastSessionId.trim()
        : null

    ids.add(entry.id)
    bindings.add(binding)
    spaces.push({
      id: entry.id,
      name: entry.name.trim(),
      folder: entry.folder,
      harness: entry.harness,
      createdAt: entry.createdAt,
      lastSessionId
    })
  }
  return spaces
}
