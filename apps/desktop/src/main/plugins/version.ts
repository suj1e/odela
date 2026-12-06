import type { PluginManifest } from '../../shared/plugins'

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/

export function versionParts(value: string): [number, number, number] | null {
  const match = VERSION_PATTERN.exec(value)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function compareVersions(left: string, right: string): number {
  const a = versionParts(left)
  const b = versionParts(right)
  if (!a || !b) throw new Error(`invalid version: ${!a ? left : right}`)
  for (let index = 0; index < 3; index += 1) {
    const difference = a[index]! - b[index]!
    if (difference !== 0) return difference
  }
  return 0
}

export function minAppBlock(
  manifest: PluginManifest,
  appVersion: string
): string | null {
  if (!manifest.minAppVersion) return null
  if (compareVersions(appVersion, manifest.minAppVersion) >= 0) return null
  return `plugin requires odela ${manifest.minAppVersion} or newer`
}

export function assertMinAppVersion(manifest: PluginManifest, appVersion: string): void {
  const reason = minAppBlock(manifest, appVersion)
  if (reason) throw new Error(reason)
}
