import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTheme } from 'next-themes'
import type { FileDocument } from '@shared/files'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { tabPoint, type TabContext, type TabHandle, type TabInput } from '@/plugins/api'
import { usePluginHost } from '@/plugins/PluginProvider'

interface PluginTabHostProps {
  pluginId: string
  contributionId: string
  input: TabInput
  onOpenFile?: (path: string) => void
  onTitleChange?: (title: string) => void
  onDirtyChange?: (dirty: boolean) => void
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function PluginTabHost({
  pluginId,
  contributionId,
  input,
  onOpenFile,
  onTitleChange,
  onDirtyChange
}: PluginTabHostProps): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const { resolvedTheme } = useTheme()
  const { host, ready } = usePluginHost()
  const [document, setDocument] = useState<FileDocument | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(input.type === 'file')
  const containerRef = useRef<HTMLDivElement>(null)
  const dirtyRef = useRef(onDirtyChange)
  dirtyRef.current = onDirtyChange
  const openFileRef = useRef(onOpenFile)
  openFileRef.current = onOpenFile
  const titleRef = useRef(onTitleChange)
  titleRef.current = onTitleChange

  useEffect(() => {
    if (input.type !== 'file') {
      setDocument(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    dirtyRef.current?.(false)
    void window.odela.files
      .openDocument(input.path)
      .then((next) => {
        if (cancelled) return
        setDocument(next)
        setLoading(false)
        titleRef.current?.(next.name)
      })
      .catch((openError: unknown) => {
        if (cancelled) return
        setError(errorMessage(openError, t('panes.files.unableToOpenFile')))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [input, t])

  useEffect(() => {
    const container = containerRef.current
    if (!container || !ready || loading) return
    if (input.type === 'file' && !document) return
    const contribution = host
      .contributions(tabPoint)
      .find(
        (candidate) => candidate.pluginId === pluginId && candidate.value.id === contributionId
      )?.value
    if (!contribution) {
      setError(t('panes.files.unableToOpenFile'))
      return
    }

    let disposed = false
    let handle: TabHandle | null = null
    container.replaceChildren()
    setError(null)
    const context: TabContext = {
      input,
      document: document ?? undefined,
      theme: resolvedTheme === 'dark' ? 'dark' : 'light',
      locale: i18n.language,
      onDirtyChange: (dirty) => dirtyRef.current?.(dirty),
      setTitle: (next) => titleRef.current?.(next),
      writeText: (content) => {
        if (!document) return Promise.reject(new Error('No document is open'))
        return window.odela.files.writeDocument(document.path, content)
      },
      openFile: (path) => openFileRef.current?.(path),
      openExternal: (url) => {
        void window.odela.files.openExternal(url)
      }
    }

    void contribution
      .load()
      .then((module) => (disposed ? undefined : module.mount(container, context)))
      .then((next) => {
        if (disposed) next?.dispose?.()
        else handle = next ?? null
      })
      .catch((viewerError: unknown) => {
        if (!disposed) setError(errorMessage(viewerError, t('panes.files.unableToOpenFile')))
      })

    return () => {
      disposed = true
      handle?.dispose?.()
      container.replaceChildren()
    }
  }, [contributionId, document, host, i18n.language, input, loading, pluginId, ready, resolvedTheme, t])

  return (
    <div className="surface-sunken flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      {document ? (
        <header className="flex h-[38px] flex-[0_0_38px] items-center border-b border-border px-3">
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground" title={document.path}>
            {document.path}
          </span>
        </header>
      ) : null}
      {error ? (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {loading ? (
        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
          {t('panes.files.openingFile')}
        </div>
      ) : null}
      <div ref={containerRef} className={loading ? 'hidden' : 'min-h-0 flex-1 overflow-hidden'} />
    </div>
  )
}
