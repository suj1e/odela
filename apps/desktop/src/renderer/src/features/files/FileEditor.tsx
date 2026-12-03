import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { undo, undoDepth } from '@codemirror/commands'
import { EditorView } from '@codemirror/view'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'
import { Undo2 } from 'lucide-react'
import { cn } from 'cn'
import type { LanguageSupport } from '@codemirror/language'
import type { FileMetadata, GitChangeKind } from '@shared/files'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'
import { formatBytes } from '@/lib/format'
import { languageFor } from './file-language'
import { gitBadge } from './git-display'

interface FileEditorProps {
  path: string
  content: string
  dirty: boolean
  savedNotice: boolean
  meta: FileMetadata | null
  changeKind: GitChangeKind | null
  preview?: ReactNode
  showUndo?: boolean
  onChange: (value: string) => void
}

export function FileEditor({
  path,
  content,
  dirty,
  savedNotice,
  meta,
  changeKind,
  preview,
  showUndo = true,
  onChange
}: FileEditorProps): React.JSX.Element {
  const { t } = useTranslation()
  const { resolvedTheme } = useTheme()
  const language = useMemo(() => (path ? languageFor(path) : null), [path])
  const [extensions, setExtensions] = useState<LanguageSupport[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const viewRef = useRef<EditorView | null>(null)

  useEffect(() => {
    let cancelled = false
    setExtensions([])
    if (!language) return

    void language.load().then((support) => {
      if (!cancelled) setExtensions([support])
    })

    return () => {
      cancelled = true
    }
  }, [language])
  useEffect(() => {
    if (preview) return
    const view = viewRef.current
    if (!view) return
    const frame = requestAnimationFrame(() => view.requestMeasure())
    return () => cancelAnimationFrame(frame)
  }, [preview])

  const badge = changeKind ? gitBadge(changeKind) : null
  const editorExtensions = useMemo(
    () => [...extensions, EditorView.lineWrapping],
    [extensions]
  )
  const status = dirty
    ? t('panes.files.unsaved')
    : savedNotice
      ? t('panes.files.saved')
      : null

  function undoChange(): void {
    const view = viewRef.current
    if (!view) return
    undo(view)
    view.focus()
  }

  return (
    <>
      <div className="flex h-[38px] flex-[0_0_38px] items-center gap-2 border-b border-border px-4 text-[11px]">
        <span className="shrink-0 text-[11px] text-foreground/80">
          {language?.name ?? t('panes.files.plainText')}
        </span>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          {meta ? (
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {formatBytes(meta.size)}
            </span>
          ) : null}
          {badge ? (
            <Hint label={t(badge.labelKey)}>
              <span className={cn('shrink-0 font-mono text-[10px] font-semibold', badge.tone)}>
                {badge.letter}
              </span>
            </Hint>
          ) : null}
          {status ? (
            <span
              className={cn(
                'shrink-0 text-[11px]',
                dirty ? 'text-chart-3' : 'text-muted-foreground'
              )}
            >
              {status}
            </span>
          ) : null}
          {canUndo && showUndo ? (
            <Hint label={t('panes.files.undoTitle')}>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 gap-1 px-[7px] text-[11px]"
                onClick={undoChange}
              >
                <Undo2 data-icon="inline-start" />
                {t('panes.files.undo')}
              </Button>
            </Hint>
          ) : null}
        </div>
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 overflow-hidden bg-canvas [&>div]:h-full [&_.cm-activeLine]:!bg-muted/30 [&_.cm-activeLineGutter]:!bg-muted/30 [&_.cm-content]:font-mono [&_.cm-content]:text-[13px] [&_.cm-editor]:h-full [&_.cm-editor]:!bg-transparent [&_.cm-gutters]:border-0 [&_.cm-gutters]:!bg-transparent [&_.cm-scroller]:overflow-auto',
          preview && 'hidden'
        )}
      >
        <CodeMirror
          value={content}
          height="100%"
          theme={resolvedTheme === 'light' ? 'light' : 'dark'}
          extensions={editorExtensions}
          onChange={onChange}
          onCreateEditor={(view) => {
            viewRef.current = view
            setCanUndo(undoDepth(view.state) > 0)
          }}
          onUpdate={(update) => {
            const next = undoDepth(update.state) > 0
            setCanUndo((current) => (current === next ? current : next))
          }}
          basicSetup={{
            lineNumbers: true,
            foldGutter: true,
            highlightActiveLine: true
          }}
        />
      </div>
      {preview}
    </>
  )
}
