import type {
  ContributionPoint,
  Disposable,
  PluginContext,
  PluginDefinition,
  PluginLogger
} from './api'
import { PLUGIN_API_VERSION, tabPoint } from './api'

interface ContributionRecord<T> {
  pluginId: string
  value: T
}

const logger: PluginLogger = {
  info: (message, ...args) => console.info(`[plugin] ${message}`, ...args),
  warn: (message, ...args) => console.warn(`[plugin] ${message}`, ...args),
  error: (message, ...args) => console.error(`[plugin] ${message}`, ...args)
}

export class PluginHost {
  readonly #plugins = new Map<string, PluginDefinition>()
  readonly #active = new Set<string>()
  readonly #contributions = new Map<string, ContributionRecord<unknown>[]>()
  readonly #disposables = new Map<string, Disposable[]>()

  register(plugin: PluginDefinition): void {
    if (this.#plugins.has(plugin.manifest.id)) return
    this.#plugins.set(plugin.manifest.id, plugin)
  }

  async activate(id: string): Promise<void> {
    if (this.#active.has(id)) return
    const plugin = this.#plugins.get(id)
    if (!plugin) return
    this.#active.add(id)
    const contribute = <T>(point: ContributionPoint<T>, value: T): Disposable => {
      const records = this.#contributions.get(point.id) ?? []
      records.push({ pluginId: id, value })
      this.#contributions.set(point.id, records as ContributionRecord<unknown>[])
      const disposable: Disposable = {
        dispose: () => {
          const current = this.#contributions.get(point.id)
          if (!current) return
          this.#contributions.set(
            point.id,
            current.filter((record) => record.value !== value)
          )
        }
      }
      const disposables = this.#disposables.get(id) ?? []
      disposables.push(disposable)
      this.#disposables.set(id, disposables)
      return disposable
    }
    const context: PluginContext = {
      apiVersion: PLUGIN_API_VERSION,
      log: logger,
      contribute,
      registerTab: (tab) => contribute(tabPoint, tab)
    }

    try {
      await plugin.activate(context)
    } catch (error) {
      logger.error(`activation failed: ${id}`, error)
    }
  }

  deactivate(id: string): void {
    for (const disposable of this.#disposables.get(id) ?? []) disposable.dispose()
    this.#disposables.delete(id)
    this.#active.delete(id)
  }

  contributions<T>(point: ContributionPoint<T>): T[] {
    return (this.#contributions.get(point.id) ?? []).map((record) => record.value as T)
  }
}
