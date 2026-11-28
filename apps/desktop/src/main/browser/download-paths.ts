import { existsSync } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve } from 'node:path'

const MAX_FILENAME_LENGTH = 120
const FALLBACK_FILENAME = 'download'

/** Keeps downloads inside the app-managed directory with a boring filename. */
export function sanitizeFilename(input: string): string {
  const base = input.split(/[\\/]/).pop() ?? ''
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .trim()

  if (!cleaned) return FALLBACK_FILENAME
  if (cleaned.length <= MAX_FILENAME_LENGTH) return cleaned

  const extension = extname(cleaned).slice(0, 12)
  const stem = cleaned.slice(0, MAX_FILENAME_LENGTH - extension.length)
  return `${stem}${extension}`
}

export function uniqueFilePath(
  directory: string,
  filename: string,
  exists: (path: string) => boolean = existsSync
): string {
  const safeName = sanitizeFilename(filename)
  const extension = extname(safeName)
  const stem = extension ? safeName.slice(0, -extension.length) : safeName

  let candidate = join(directory, safeName)
  for (let index = 1; exists(candidate); index += 1) {
    candidate = join(directory, `${stem} (${index})${extension}`)
  }
  return candidate
}

export function isInsideDirectory(directory: string, target: string): boolean {
  const base = resolve(directory)
  const candidate = resolve(target)
  const rel = relative(base, candidate)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}
