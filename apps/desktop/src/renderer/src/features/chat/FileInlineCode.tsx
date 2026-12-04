import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { fileReferenceCandidate } from './file-reference'

type InlineCodeProps = ComponentProps<'code'> & {
  node?: unknown
  root?: string
  onOpenFile?: (path: string) => void
}

const fileCache = new Map<string, Promise<string | null>>()
const FILE_CACHE_LIMIT = 300

function inlineText(children: ReactNode): string | null {
  if (typeof children === 'string' || typeof children === 'number') return String(children)
  if (
    Array.isArray(children) &&
    children.every((child) => typeof child === 'string' || typeof child === 'number')
  ) {
    return children.join('')
  }
  return null
}

function resolveFileReference(root: string, value: string): Promise<string | null> {
  const candidate = fileReferenceCandidate(value)
  if (!candidate) return Promise.resolve(null)

  const key = `${root}\0${candidate}`
  const cached = fileCache.get(key)
  if (cached) return cached

  const request = window.odela.files
    .metadata(root, candidate)
    .then((metadata) => (metadata.type === 'file' ? metadata.path : null))
    .catch(() => null)
  fileCache.set(key, request)
  if (fileCache.size > FILE_CACHE_LIMIT) {
    const oldest = fileCache.keys().next().value
    if (oldest) fileCache.delete(oldest)
  }
  return request
}

function useResolvedFile(
  root: string | undefined,
  text: string | null,
  enabled: boolean
): string | null {
  const [resolved, setResolved] = useState<string | null>(null)

  useEffect(() => {
    setResolved(null)
    if (!enabled || !root || !text) return
    let cancelled = false
    void resolveFileReference(root, text).then((path) => {
      if (!cancelled) setResolved(path)
    })
    return () => {
      cancelled = true
    }
  }, [enabled, root, text])

  return resolved
}

/**
 * Inline code stays visually identical to ordinary code until it is confirmed
 * to point at a file in the current workspace. Only then does it gain link
 * semantics and a hover/focus underline.
 */
export function FileInlineCode({
  children,
  className,
  node: _node,
  root,
  onOpenFile,
  ...props
}: InlineCodeProps): React.JSX.Element {
  const { t } = useTranslation()
  const text = inlineText(children)
  const target = useResolvedFile(root, text, Boolean(onOpenFile))
  const label = target
    ? t('chat.markdown.openFile', { path: target })
    : undefined

  if (!target || !onOpenFile) {
    return (
      <code {...props} className={className}>
        {children}
      </code>
    )
  }

  const file = target
  const openFile = onOpenFile
  function activate(): void {
    openFile(file)
  }

  return (
    <code
      {...props}
      className={cn(
        className,
        'cursor-pointer transition-colors hover:underline hover:underline-offset-[3px] focus-visible:underline focus-visible:underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
      )}
      role="link"
      tabIndex={0}
      title={label}
      aria-label={label}
      data-file-link={target}
      onClick={(event) => {
        event.preventDefault()
        activate()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        activate()
      }}
    >
      {children}
    </code>
  )
}
