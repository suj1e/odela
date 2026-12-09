import filenamify from 'filenamify'

const MAX_FILENAME_LENGTH = 80
const FALLBACK_STEM = 'session'

/** Builds a safe default filename for a session HTML export. */
export function sessionExportFilename(title: string | undefined): string {
  // Drop any path components without treating a title like "Note: x" as a
  // Windows drive and losing the part before the colon.
  const base = (title ?? '').replace(/\\/g, '/').split('/').pop() ?? ''
  const cleaned = filenamify(base, {
    replacement: '-',
    maxLength: MAX_FILENAME_LENGTH
  })
    .trim()
    .replace(/^[.-\s]+/, '')
    .replace(/[.-\s]+$/, '')
    .replace(/\.html?$/i, '')
  return `${cleaned || FALLBACK_STEM}.html`
}
