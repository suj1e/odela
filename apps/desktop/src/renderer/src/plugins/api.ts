import type { FileDocument } from '@shared/files'
import type { PluginManifest } from '@shared/plugins'

export const PLUGIN_API_VERSION = 1

export interface Disposable {
  dispose(): void
}

export interface ContributionPoint<T> {
  readonly id: string
  readonly __type?: T
}

export function contributionPoint<T>(id: string): ContributionPoint<T> {
  return { id }
}

/** A contribution owned by one plugin. Ids are scoped to the owning plugin. */
export interface Contribution<T> {
  pluginId: string
  value: T
}

export interface PluginLogger {
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
}

export interface PluginContext {
  apiVersion: number
  contribute<T>(point: ContributionPoint<T>, value: T): Disposable
  registerTab(tab: TabContribution): Disposable
  log: PluginLogger
}

export interface PluginDefinition {
  manifest: PluginManifest
  activate(context: PluginContext): void | Promise<void>
  /** Release side effects registered outside the contribution disposables. */
  deactivate?(): void | Promise<void>
}

/** A tab request is the input shared by every tab provider. */
export type TabInput =
  | { type: 'file'; path: string }
  | { type: 'plugin'; contributionId: string; payload?: unknown }
  | { type: 'command'; command: string; payload?: unknown }

export interface TabHandle {
  dispose?(): void
}

export interface TabContext {
  input: TabInput
  document?: FileDocument
  theme: 'light' | 'dark'
  locale: string
  onDirtyChange(dirty: boolean): void
  setTitle(title: string): void
  writeText(content: string): Promise<void>
  openFile(path: string): void
  openExternal(url: string): void
}

export interface TabModule {
  mount(container: HTMLElement, context: TabContext): TabHandle | Promise<TabHandle>
}

export interface TabContribution {
  /** Unique within the owning plugin; the host scopes it by plugin id. */
  id: string
  priority?: number
  /** Singleton tabs focus an existing instance; multi tabs create a new one. */
  policy?: 'single' | 'multi'
  match(input: TabInput): boolean
  load(): Promise<TabModule>
}

export const tabPoint = contributionPoint<TabContribution>('tab')
