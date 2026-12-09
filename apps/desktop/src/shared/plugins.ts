export const PLUGIN_API_VERSION = 1

export interface PluginManifest {
  id: string
  name: string
  version: string
  apiVersion: number
  main: string
  styles?: string[]
  minAppVersion?: string
  description?: string
  category?: string
  icon?: string
}

export type PluginSource =
  | { kind: 'github'; value: string }
  | { kind: 'npm'; value: string }
  | { kind: 'url'; value: string }
  | { kind: 'local'; value: string }

export interface PluginPreview {
  token: string
  source: PluginSource
  local: boolean
  manifest: PluginManifest
  archiveSha256: string | null
}

export interface PluginRollback {
  version: string
  archiveSha256: string | null
}

export interface InstalledPlugin {
  manifest: PluginManifest
  source: PluginSource
  enabled: boolean
  directory: string
  mainUrl: string
  styleUrls: string[]
  iconUrl: string | null
  archiveSha256: string | null
  blockedReason: string | null
  rollback: PluginRollback | null
}

export interface PluginsApi {
  list: () => Promise<InstalledPlugin[]>
  preview: (source: string) => Promise<PluginPreview>
  previewLocal: (path: string) => Promise<PluginPreview>
  installPreview: (token: string) => Promise<InstalledPlugin>
  discardPreview: (token: string) => Promise<void>
  update: (id: string) => Promise<InstalledPlugin>
  rollback: (id: string) => Promise<InstalledPlugin>
  pickFolder: () => Promise<string | null>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  remove: (id: string) => Promise<void>
  onChanged: (listener: () => void) => () => void
}

export const PLUGINS_IPC = {
  list: 'plugins:list',
  preview: 'plugins:preview',
  previewLocal: 'plugins:preview-local',
  installPreview: 'plugins:install-preview',
  discardPreview: 'plugins:discard-preview',
  update: 'plugins:update',
  rollback: 'plugins:rollback',
  pickFolder: 'plugins:pick-folder',
  setEnabled: 'plugins:set-enabled',
  remove: 'plugins:remove',
  changed: 'plugins:changed'
} as const
