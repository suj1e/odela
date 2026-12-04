import type { TabInput } from '../api'

const TEXT_EXTENSIONS = new Set([
  'txt', 'text', 'md', 'markdown', 'mdx', 'json', 'jsonc', 'yaml', 'yml', 'toml', 'ini',
  'csv', 'tsv', 'xml', 'html', 'htm', 'css', 'scss', 'less', 'js', 'jsx', 'mjs', 'cjs',
  'ts', 'tsx', 'mts', 'cts', 'vue', 'svelte', 'py', 'go', 'rs', 'java', 'c', 'h', 'cpp',
  'hpp', 'cc', 'cs', 'rb', 'php', 'sh', 'bash', 'zsh', 'fish', 'sql', 'graphql', 'gql',
  'swift', 'kt', 'kts', 'lua', 'r', 'dart', 'ex', 'exs', 'erl', 'hrl', 'hs', 'clj', 'cljs',
  'fs', 'fsx', 'scala', 'pl', 'pm', 'vim', 'conf', 'env', 'log', 'diff', 'patch'
])

export function fileExtension(input: TabInput): string {
  if (input.type !== 'file') return ''
  const value = input.path.replaceAll('\\', '/').split('/').pop() ?? ''
  const dot = value.lastIndexOf('.')
  return dot > 0 ? value.slice(dot + 1).toLowerCase() : ''
}

export function fileName(input: TabInput): string {
  if (input.type !== 'file') return ''
  return input.path.replaceAll('\\', '/').split('/').filter(Boolean).pop() ?? input.path
}

export function isTextFile(input: TabInput): boolean {
  if (input.type !== 'file') return false
  const extension = fileExtension(input)
  if (!extension) return true
  return TEXT_EXTENSIONS.has(extension)
}
