import { readFile, readdir, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import type { PluginManifest } from '../../shared/plugins'
import { resolveInside } from './paths'
import { versionParts } from './version'

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/
const RESERVED_PREFIX = 'odela.builtin.'
const MAX_MANIFEST_BYTES = 64 * 1024
const MAX_ICON_BYTES = 1024 * 1024
const ICON_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.svg', '.webp', '.avif'])
const FIELDS: Record<string, true> = {
  id: true,
  name: true,
  version: true,
  apiVersion: true,
  main: true,
  styles: true,
  minAppVersion: true,
  description: true,
  category: true,
  icon: true
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('plugin.json must be an object')
  }
  return value as Record<string, unknown>
}

function stringField(value: Record<string, unknown>, key: string): string {
  const field = value[key]
  if (typeof field !== 'string' || !field) throw new Error(`plugin ${key} is required`)
  return field
}

async function requireFile(root: string, value: string, label: string): Promise<void> {
  const info = await stat(resolveInside(root, value))
  if (!info.isFile()) throw new Error(`plugin ${label} is not a file`)
}

function optionalText(value: Record<string, unknown>, key: string, max: number): string | undefined {
  if (value[key] === undefined) return undefined
  const field = stringField(value, key)
  if (field.length > max) throw new Error(`plugin ${key} is too long`)
  return field
}

export async function findPluginRoot(root: string): Promise<string> {
  if (await hasManifest(root)) return root
  const entries = await readdir(root, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const candidate = join(root, entry.name)
    if (await hasManifest(candidate)) return candidate
  }
  throw new Error('plugin.json was not found in the package')
}

/** Read and enforce the v1 manifest contract before a plugin is stored. */
export async function readPluginManifest(root: string): Promise<PluginManifest> {
  const file = join(root, 'plugin.json')
  const info = await stat(file)
  if (info.size > MAX_MANIFEST_BYTES) throw new Error('plugin.json is too large')
  const value = record(JSON.parse(await readFile(file, 'utf8')))

  for (const key of Object.keys(value)) {
    if (!FIELDS[key]) throw new Error(`plugin.json has an unknown field: ${key}`)
  }

  const id = stringField(value, 'id')
  if (!ID_PATTERN.test(id)) throw new Error('invalid plugin id')
  if (id.startsWith(RESERVED_PREFIX)) {
    throw new Error('plugin id uses the reserved odela.builtin namespace')
  }
  const name = stringField(value, 'name')
  const version = stringField(value, 'version')
  if (value.apiVersion !== 1) {
    throw new Error(`unsupported plugin apiVersion: ${String(value.apiVersion)}`)
  }
  const main = stringField(value, 'main')
  await requireFile(root, main, 'main')

  const description = optionalText(value, 'description', 160)
  const category = optionalText(value, 'category', 40)
  let icon: string | undefined
  if (value.icon !== undefined) {
    icon = stringField(value, 'icon')
    if (icon.length > 256) throw new Error('plugin icon path is too long')
    if (!ICON_EXTENSIONS.has(extname(icon).toLowerCase())) {
      throw new Error('plugin icon must be png, jpg, jpeg, svg, webp, or avif')
    }
    const iconPath = resolveInside(root, icon)
    const iconInfo = await stat(iconPath)
    if (!iconInfo.isFile()) throw new Error('plugin icon is not a file')
    if (iconInfo.size > MAX_ICON_BYTES) throw new Error('plugin icon is too large')
  }

  let minAppVersion: string | undefined
  if (value.minAppVersion !== undefined) {
    const candidate = stringField(value, 'minAppVersion')
    if (!versionParts(candidate)) throw new Error('plugin minAppVersion is not a version')
    minAppVersion = candidate
  }

  let styles: string[] | undefined
  if (value.styles !== undefined) {
    if (!Array.isArray(value.styles)) throw new Error('plugin styles must be an array')
    styles = value.styles.map((style) => {
      if (typeof style !== 'string' || !style) throw new Error('plugin styles must be strings')
      return style
    })
    for (const style of styles) await requireFile(root, style, 'style')
  }

  return {
    id,
    name,
    version,
    apiVersion: 1,
    main,
    ...(styles ? { styles } : {}),
    ...(minAppVersion ? { minAppVersion } : {}),
    ...(description ? { description } : {}),
    ...(category ? { category } : {}),
    ...(icon ? { icon } : {})
  }
}

async function hasManifest(root: string): Promise<boolean> {
  try {
    return (await stat(join(root, 'plugin.json'))).isFile()
  } catch {
    return false
  }
}
