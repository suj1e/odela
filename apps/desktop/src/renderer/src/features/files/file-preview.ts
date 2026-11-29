export type PreviewKind = 'markdown' | 'mermaid' | 'svg'
export type FileViewMode = 'source' | 'preview'

export function previewKind(path: string): PreviewKind | null {
  const lower = path.toLowerCase()
  if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.mdx')) {
    return 'markdown'
  }
  if (lower.endsWith('.mmd') || lower.endsWith('.mermaid')) return 'mermaid'
  if (lower.endsWith('.svg')) return 'svg'
  return null
}

/** Resolve a Markdown relative reference against the current workspace file. */
export function resolveWorkspacePath(currentFile: string, reference: string): string | null {
  let value = reference.trim()
  if (!value || value.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(value)) return null

  value = value.split(/[?#]/, 1)[0] ?? ''
  try {
    value = decodeURIComponent(value)
  } catch {
    // Keep the raw reference when it is not valid percent-encoding.
  }

  const source = value.startsWith('/') ? value.slice(1) : value
  const base = value.startsWith('/') || !currentFile.includes('/')
    ? ''
    : currentFile.slice(0, currentFile.lastIndexOf('/'))
  const parts = base ? base.split('/') : []

  for (const segment of source.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      if (parts.length === 0) return null
      parts.pop()
      continue
    }
    parts.push(segment)
  }

  return parts.join('/') || null
}
