import type {
  Contribution,
  ContributionPoint,
  Disposable,
  PluginContext,
  PluginDefinition,
  PluginLogger,
  TabContribution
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

  register(plugin: PluginDefinition): boolean {
    if (this.#plugins.has(plugin.manifest.id)) {
      logger.error(`duplicate plugin id ignored: ${plugin.manifest.id}`)
      return false
    }
    this.#plugins.set(plugin.manifest.id, plugin)
    return true
  }

  async activate(id: string): Promise<void> {
    if (this.#active.has(id)) return
    const plugin = this.#plugins.get(id)
    if (!plugin) throw new Error(`plugin is not registered: ${id}`)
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
      registerTab: (tab) => {
        const duplicate = (this.#contributions.get(tabPoint.id) ?? []).some(
          (record) => record.pluginId === id && (record.value as TabContribution).id === tab.id
        )
        if (duplicate) {
          logger.error(`duplicate tab contribution ignored: ${id}/${tab.id}`)
          return { dispose: () => undefined }
        }
        return contribute(tabPoint, tab)
      }
    }

    try {
      await plugin.activate(context)
    } catch (error) {
      this.#disposeContributions(id)
      throw error
    }
    this.#active.add(id)
  }

  async deactivate(id: string): Promise<void> {
    const plugin = this.#plugins.get(id)
    if (this.#active.has(id)) {
      try {
        await plugin?.deactivate?.()
      } catch (error) {
        logger.error(`deactivation failed: ${id}`, error)
      }
    }
    this.#disposeContributions(id)
    this.#active.delete(id)
  }

  /** Deactivate every plugin and drop all contributions. */
  async dispose(): Promise<void> {
    for (const id of [...this.#active]) await this.deactivate(id)
    this.#plugins.clear()
    this.#contributions.clear()
    this.#disposables.clear()
  }

  contributions<T>(point: ContributionPoint<T>): Contribution<T>[] {
    return (this.#contributions.get(point.id) ?? []).map((record) => ({
      pluginId: record.pluginId,
      value: record.value as T
    }))
  }

  #disposeContributions(id: string): void {
    for (const disposable of this.#disposables.get(id) ?? []) disposable.dispose()
    this.#disposables.delete(id)
  }
}
