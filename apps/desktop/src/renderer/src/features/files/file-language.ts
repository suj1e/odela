import type { Extension } from '@codemirror/state'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'

export function languageFor(path: string): Extension | null {
  const extension = path.split('.').pop()?.toLowerCase()
  if (!extension) return null
  if (['js', 'jsx', 'ts', 'tsx'].includes(extension)) {
    return javascript({ typescript: extension.startsWith('ts'), jsx: extension.endsWith('x') })
  }
  if (extension === 'json') return json()
  if (['md', 'mdx'].includes(extension)) return markdown()
  if (['py', 'pyi'].includes(extension)) return python()
  return null
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
