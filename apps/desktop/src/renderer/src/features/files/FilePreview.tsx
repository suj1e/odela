import { useEffect, useMemo, useState, type ComponentProps } from 'react'
import { cjk } from '@streamdown/cjk'
import { code } from '@streamdown/code'
import { createMermaidPlugin } from '@streamdown/mermaid'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'
import { Streamdown, type Components } from 'streamdown'
import { imageMimeType } from '@shared/files'
import { mathPlugin } from '@/lib/streamdown-math'
import { resolveWorkspacePath, type PreviewKind } from './file-preview'

interface FilePreviewProps {
  root: string
  path: string
  kind: PreviewKind
  content: string
  onOpenFile: (path: string) => void
  onOpenExternal: (url: string) => void
}

type AnchorProps = ComponentProps<'a'> & { node?: unknown }
type ImageProps = ComponentProps<'img'> & { node?: unknown }

function MarkdownLink({
  href,
  children,
  currentPath,
  onOpenFile,
  onOpenExternal,
  node: _node,
  ...props
}: AnchorProps & {
  currentPath: string
  onOpenFile: (path: string) => void
  onOpenExternal: (url: string) => void
}): React.JSX.Element {
  function handleClick(event: React.MouseEvent<HTMLAnchorElement>): void {
    if (!href || href.startsWith('#')) return
    if (/^https?:\/\//i.test(href)) {
      event.preventDefault()
      onOpenExternal(href)
      return
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      event.preventDefault()
      return
    }
    const target = resolveWorkspacePath(currentPath, href)
    if (target) {
      event.preventDefault()
      onOpenFile(target)
    }
  }

  return (
    <a
      {...props}
      href={href}
      rel="noreferrer"
      onClick={handleClick}
    >
      {children}
    </a>
  )
}

function MarkdownImage({
  src,
  alt,
  node: _node,
  currentPath,
  root,
  ...props
}: ImageProps & { root: string; currentPath: string }): React.JSX.Element {
  const { t } = useTranslation()
  const source = typeof src === 'string' ? src : ''
  const [resolved, setResolved] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setResolved(null)
    setFailed(false)

    if (!source) {
      setFailed(true)
      return
    }
    if (/^(https?:\/\/|data:image\/)/i.test(source)) {
      setResolved(source)
      return
    }

    const path = resolveWorkspacePath(currentPath, source)
    if (!path || !imageMimeType(path)) {
      setFailed(true)
      return
    }

    window.odela.files
      .readImage(root, path)
      .then((image) => {
        if (!cancelled) setResolved(image.dataUrl)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })

    return () => {
      cancelled = true
    }
  }, [currentPath, root, source])

  if (failed) {
    return <span className="text-xs text-muted-foreground">{alt || t('panes.files.imageLoadFailed')}</span>
  }
  if (!resolved) {
    return <span className="text-xs text-muted-foreground">{t('panes.files.loadingImage')}</span>
  }

  return <img {...props} src={resolved} alt={alt ?? ''} data-streamdown="image" />
}

export function FilePreview({
  root,
  path,
  kind,
  content,
  onOpenFile,
  onOpenExternal
}: FilePreviewProps): React.JSX.Element {
  const { resolvedTheme } = useTheme()
  const mermaid = useMemo(
    () =>
      createMermaidPlugin({
        config: {
          securityLevel: 'strict',
          theme: resolvedTheme === 'light' ? 'default' : 'dark'
        }
      }),
    [resolvedTheme]
  )
  const components = useMemo<Components>(
    () => ({
      a: (props) => (
        <MarkdownLink
          {...props}
          currentPath={path}
          onOpenFile={onOpenFile}
          onOpenExternal={onOpenExternal}
        />
      ),
      img: (props) => <MarkdownImage {...props} root={root} currentPath={path} />
    }),
    [onOpenExternal, onOpenFile, path, root]
  )
  const markdown =
    kind === 'mermaid'
      ? '\u0060\u0060\u0060mermaid\n' + content.replace(/\s+$/, '') + '\n\u0060\u0060\u0060'
      : content

  return (
    <div className="min-h-0 flex-1 overflow-y-auto surface-sunken">
      <div className="mx-auto w-full px-6 py-5">
        <Streamdown
          mode="static"
          className="max-w-none"
          plugins={{ cjk, code, math: mathPlugin, mermaid }}
          components={components}
          controls={false}
          linkSafety={{ enabled: true }}
        >
          {markdown}
        </Streamdown>
      </div>
    </div>
  )
}
