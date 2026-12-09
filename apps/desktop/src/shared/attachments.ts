import type { PromptImage } from './protocol'

/** Limits shared by the chat drop target and the main-process reader. */
export const ATTACHMENT_LIMITS = {
  maxFiles: 6,
  maxImageBytes: 10 * 1024 * 1024,
  maxTextBytes: 512 * 1024,
  maxPdfBytes: 25 * 1024 * 1024,
  maxPdfPages: 200
} as const

export type PromptAttachmentKind = 'image' | 'text' | 'pdf' | 'unsupported'

export interface PromptAttachmentInput {
  /** Renderer-side id used to map preparation errors back to a chip. */
  id: string
  name: string
  path: string
  size: number
  mimeType: string
}

export type PromptAttachmentErrorCode =
  | 'too-many'
  | 'missing-path'
  | 'not-file'
  | 'image-too-large'
  | 'text-too-large'
  | 'pdf-too-large'
  | 'unsupported'
  | 'invalid-utf8'
  | 'pdf-empty'
  | 'read-failed'

export interface PromptAttachmentError {
  id: string
  name: string
  code: PromptAttachmentErrorCode
  detail?: string
}

export interface PreparedPromptAttachments {
  /** Harness-readable `<file>` blocks, joined with newlines. */
  text: string
  images: PromptImage[]
  errors: PromptAttachmentError[]
}

export const ATTACHMENTS_IPC = {
  prepare: 'attachments:prepare'
} as const

export interface AttachmentsApi {
  prepare: (attachments: PromptAttachmentInput[]) => Promise<PreparedPromptAttachments>
}

const IMAGE_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif'
}

const IMAGE_MIMES: Record<string, true> = {
  'image/png': true,
  'image/jpeg': true,
  'image/gif': true,
  'image/webp': true,
  'image/avif': true
}

export function isSupportedImageMime(mimeType: string): boolean {
  return IMAGE_MIMES[mimeType.toLowerCase()] === true
}

const TEXT_EXTENSIONS: Record<string, true> = {
  '.astro': true,
  '.bash': true,
  '.c': true,
  '.cc': true,
  '.cfg': true,
  '.clj': true,
  '.cljs': true,
  '.cmake': true,
  '.conf': true,
  '.cpp': true,
  '.cs': true,
  '.css': true,
  '.csv': true,
  '.cxx': true,
  '.dart': true,
  '.dockerfile': true,
  '.editorconfig': true,
  '.elm': true,
  '.env': true,
  '.erl': true,
  '.ex': true,
  '.exs': true,
  '.fish': true,
  '.gitignore': true,
  '.go': true,
  '.gradle': true,
  '.graphql': true,
  '.gql': true,
  '.h': true,
  '.hcl': true,
  '.hpp': true,
  '.hs': true,
  '.htm': true,
  '.html': true,
  '.ini': true,
  '.java': true,
  '.js': true,
  '.json': true,
  '.jsonc': true,
  '.jsx': true,
  '.kt': true,
  '.kts': true,
  '.less': true,
  '.log': true,
  '.lua': true,
  '.md': true,
  '.markdown': true,
  '.mjs': true,
  '.mm': true,
  '.nim': true,
  '.php': true,
  '.pl': true,
  '.properties': true,
  '.proto': true,
  '.ps1': true,
  '.py': true,
  '.r': true,
  '.rb': true,
  '.rs': true,
  '.sass': true,
  '.scala': true,
  '.scss': true,
  '.sh': true,
  '.sql': true,
  '.svelte': true,
  '.swift': true,
  '.tf': true,
  '.toml': true,
  '.ts': true,
  '.tsv': true,
  '.tsx': true,
  '.txt': true,
  '.vue': true,
  '.xml': true,
  '.yaml': true,
  '.yml': true,
  '.zig': true,
  '.zsh': true,
}

const TEXT_NAMES: Record<string, true> = {
  'agents.md': true,
  'changelog': true,
  'changelog.md': true,
  'cmakelists.txt': true,
  'dockerfile': true,
  'gemfile': true,
  'justfile': true,
  'license': true,
  'license.md': true,
  'makefile': true,
  'notice': true,
  'package.json': true,
  'procfile': true,
  'readme': true,
  'readme.md': true,
  'tsconfig.json': true,
}

/** Classifies a dropped file without reading it, for immediate chip feedback. */
export function promptAttachmentKind(name: string, mimeType: string): PromptAttachmentKind {
  const lower = name.toLowerCase()
  const mime = mimeType.toLowerCase()
  const dot = lower.lastIndexOf('.')
  const extension = dot === -1 ? '' : lower.slice(dot)

  if (mime.startsWith('image/')) return isSupportedImageMime(mime) ? 'image' : 'unsupported'
  if (IMAGE_MIME_TYPES[extension]) return 'image'
  if (mime === 'application/pdf' || extension === '.pdf') return 'pdf'
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/x-yaml' ||
    mime === 'application/yaml' ||
    mime.endsWith('+json') ||
    mime.endsWith('+xml')
  ) {
    return 'text'
  }
  if (lower.startsWith('.') && lower.indexOf('.', 1) === -1) return 'text'
  if (lower.startsWith('.env')) return 'text'
  if (TEXT_EXTENSIONS[extension] || TEXT_NAMES[lower]) return 'text'
  return 'unsupported'
}

export function attachmentSizeError(
  kind: PromptAttachmentKind,
  size: number
): PromptAttachmentErrorCode | undefined {
  if (kind === 'image' && size > ATTACHMENT_LIMITS.maxImageBytes) return 'image-too-large'
  if (kind === 'text' && size > ATTACHMENT_LIMITS.maxTextBytes) return 'text-too-large'
  if (kind === 'pdf' && size > ATTACHMENT_LIMITS.maxPdfBytes) return 'pdf-too-large'
  if (kind === 'unsupported') return 'unsupported'
  return undefined
}

export function attachmentMimeType(name: string, mimeType: string): string {
  const lower = name.toLowerCase()
  const dot = lower.lastIndexOf('.')
  const extension = dot === -1 ? '' : lower.slice(dot)
  const fromExtension =
    IMAGE_MIME_TYPES[extension] ?? (extension === '.pdf' ? 'application/pdf' : undefined)
  if (fromExtension) return fromExtension
  return mimeType || 'text/plain'
}
