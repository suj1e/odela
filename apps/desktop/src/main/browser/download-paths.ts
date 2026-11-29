import { existsSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path'
import filenamify from 'filenamify'

const MAX_FILENAME_LENGTH = 120
const FALLBACK_FILENAME = 'download'

/** Keeps downloads inside the app-managed directory with a boring filename. */
export function sanitizeFilename(input: string): string {
  const base = basename(input.replace(/\\/g, '/'))
  if (!base.trim()) return FALLBACK_FILENAME

  const cleaned = filenamify(base, {
    replacement: '_',
    maxLength: MAX_FILENAME_LENGTH
  })
    .trim()
    .replace(/^\.+/, '')

  return cleaned || FALLBACK_FILENAME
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
