import { isAbsolute, resolve, sep } from 'node:path'

/** Resolve a plugin-relative path and reject anything that leaves its root. */
export function resolveInside(root: string, value: string): string {
  if (!value || isAbsolute(value)) throw new Error('plugin path must be relative')
  const target = resolve(root, value)
  if (!isInside(root, target)) throw new Error('plugin path escapes its directory')
  return target
}

export function isInside(root: string, target: string): boolean {
  return target === root || target.startsWith(`${root}${sep}`)
}
