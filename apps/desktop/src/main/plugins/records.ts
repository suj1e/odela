import { sep } from 'node:path'
import type { InstalledPlugin, PluginManifest, PluginSource } from '../../shared/plugins'
import { minAppBlock } from './version'

export interface RollbackRecord {
  manifest: PluginManifest
  source: PluginSource
  directory: string
  archiveSha256: string | null
}

export interface PluginRecord {
  manifest: PluginManifest
  source: PluginSource
  enabled: boolean
  directory: string
  archiveSha256: string | null
  rollback: RollbackRecord | null
}

export function installedView(record: PluginRecord, appVersion: string): InstalledPlugin {
  const base = `odela-plugin://${record.manifest.id}/`
  const blockedReason = minAppBlock(record.manifest, appVersion)
  return {
    manifest: record.manifest,
    source: record.source,
    enabled: record.enabled && !blockedReason,
    directory: record.directory,
    mainUrl: `${base}${record.manifest.main.split(sep).join('/')}`,
    styleUrls: (record.manifest.styles ?? []).map(
      (style) => `${base}${style.split(sep).join('/')}`
    ),
    iconUrl: record.manifest.icon
      ? `${base}${record.manifest.icon.split(sep).join('/')}`
      : null,
    archiveSha256: record.archiveSha256,
    blockedReason,
    rollback: record.rollback
      ? {
          version: record.rollback.manifest.version,
          archiveSha256: record.rollback.archiveSha256
        }
      : null
  }
}
