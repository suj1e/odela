const WINDOWS_DRIVE = /^[a-z]:[\\/]/i
const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const EXTENSION = /\.[a-z0-9][a-z0-9._-]*$/i

/**
 * Return a normalized local file reference when an inline code span looks like
 * a file path. The caller still resolves it against the session cwd and the
 * local filesystem; this only keeps ordinary inline code from being queried.
 */
export function fileReferenceCandidate(value: string): string | null {
  const text = value.trim()
  if (!text || text !== value || text.length > 400) return null
  if (/[\r\n\t]/.test(text)) return null
  if (text.startsWith('#') || text.startsWith('-') || text.startsWith('!')) return null
  if (text.includes('://')) return null
  if (SCHEME.test(text) && !WINDOWS_DRIVE.test(text)) return null

  const normalized = text.replaceAll('\\', '/')
  if (normalized === '.' || normalized === '..') return null

  const basename = normalized.split('/').filter(Boolean).at(-1) ?? ''
  const pathLike = normalized.includes('/') || normalized.startsWith('/') || WINDOWS_DRIVE.test(text)
  if (!EXTENSION.test(basename) && !pathLike) return null
  return normalized
}
