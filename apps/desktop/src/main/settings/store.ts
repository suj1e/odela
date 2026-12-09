import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  DEFAULT_SETTINGS,
  SETTINGS_VERSION,
  parseSettings,
  type DesktopSettings
} from '../../shared/settings'

/** Main-process JSON settings store under Electron's userData directory. */
export class SettingsStore {
  readonly #file: string
  #settings: DesktopSettings | null = null
  #queue: Promise<void> = Promise.resolve()

  constructor(filePath: string) {
    this.#file = filePath
  }

  async get(): Promise<DesktopSettings> {
    return { ...(await this.#load()) }
  }

  async update(patch: Partial<DesktopSettings>): Promise<DesktopSettings> {
    return this.#serialize(async () => {
      const current = await this.#load()
      const next = parseSettings(JSON.stringify({ ...current, ...patch }))
      this.#settings = next
      await this.#write(next)
      return { ...next }
    })
  }

  async reset(): Promise<DesktopSettings> {
    return this.#serialize(async () => {
      this.#settings = DEFAULT_SETTINGS
      await this.#write(DEFAULT_SETTINGS)
      return { ...DEFAULT_SETTINGS }
    })
  }

  async flush(): Promise<void> {
    await this.#queue
  }

  #serialize<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(work, work)
    this.#queue = result.then(
      () => undefined,
      () => undefined
    )
    return result
  }

  async #load(): Promise<DesktopSettings> {
    if (this.#settings) return this.#settings
    try {
      this.#settings = parseSettings(await readFile(this.#file, 'utf8'))
    } catch {
      this.#settings = DEFAULT_SETTINGS
    }
    return this.#settings
  }

  async #write(settings: DesktopSettings): Promise<void> {
    const payload = `${JSON.stringify({ version: SETTINGS_VERSION, ...settings }, null, 2)}\n`
    const temporary = `${this.#file}.${process.pid}.${randomUUID()}.tmp`
    await mkdir(dirname(this.#file), { recursive: true })
    try {
      await writeFile(temporary, payload, { encoding: 'utf8', mode: 0o600 })
      await rename(temporary, this.#file)
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined)
      throw error
    }
  }
}
