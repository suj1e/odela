export const PLUGIN_API_VERSION = 1

export interface PluginManifest {
  id: string
  name: string
  version: string
  apiVersion: number
  main: string
  styles?: string[]
}

export type PluginSource =
  | { kind: 'github'; value: string }
  | { kind: 'npm'; value: string }
  | { kind: 'url'; value: string }
  | { kind: 'local'; value: string }

export interface InstalledPlugin {
  manifest: PluginManifest
  source: PluginSource
  enabled: boolean
  directory: string
  mainUrl: string
  styleUrls: string[]
}

export interface PluginsApi {
  list: () => Promise<InstalledPlugin[]>
  install: (source: string) => Promise<InstalledPlugin>
  installLocal: (path: string) => Promise<InstalledPlugin>
  pickFolder: () => Promise<string | null>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  remove: (id: string) => Promise<void>
  onChanged: (listener: () => void) => () => void
}

export const PLUGINS_IPC = {
  list: 'plugins:list',
  install: 'plugins:install',
  installLocal: 'plugins:install-local',
  setEnabled: 'plugins:set-enabled',
  remove: 'plugins:remove',
  pickFolder: 'plugins:pick-folder',
  changed: 'plugins:changed'
} as const
