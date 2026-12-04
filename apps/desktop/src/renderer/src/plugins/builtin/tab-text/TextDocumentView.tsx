import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileDocument } from '@shared/files'
import { Code2, Eye } from 'lucide-react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Hint } from '@/features/hints/Hint'
import { FilesEditorArea } from '@/features/files/FilesEditorArea'
import { documentDraft, setDocumentDraft } from '@/features/files/document-drafts'
import { previewKind, type FileViewMode, type PreviewKind } from '@/features/files/file-preview'
import type { TabContext } from '../../api'

function TextDocumentView({
  document,
  context
}: {
  document: FileDocument
  context: TabContext
}): React.JSX.Element {
  const { t } = useTranslation()
  const draft = documentDraft(document.path)
  const restoreDraft = draft && draft.content !== draft.saved
  const [content, setContent] = useState(restoreDraft ? draft.content : (document.content ?? ''))
  const [saved, setSaved] = useState(restoreDraft ? draft.saved : (document.content ?? ''))
  const [savedNotice, setSavedNotice] = useState(false)
  const [viewModes, setViewModes] = useState<Record<PreviewKind, FileViewMode>>({
    markdown: 'source',
    mermaid: 'preview',
    svg: 'preview'
  })

  const dirty = content !== saved
  const selectedPreviewKind = previewKind(document.path)
  const selectedViewMode = selectedPreviewKind ? viewModes[selectedPreviewKind] : 'source'

  useEffect(() => {
    if (!draft) setDocumentDraft(document.path, { content, saved })
    // The initial draft snapshot is intentionally captured once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    context.onDirtyChange(dirty)
  }, [context, dirty])

  async function save(): Promise<void> {
    if (!dirty) return
    try {
      await context.writeText(content)
      setSaved(content)
      setDocumentDraft(document.path, { content, saved: content })
      setSavedNotice(true)
    } catch {
      // The host owns file errors; keep the draft and let it report on next save.
    }
  }

  function changeContent(next: string): void {
    setContent(next)
    setDocumentDraft(document.path, { content: next, saved })
    setSavedNotice(false)
  }

  function changeViewMode(mode: FileViewMode): void {
    if (!selectedPreviewKind) return
    setViewModes((current) => ({ ...current, [selectedPreviewKind]: mode }))
  }

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
          event.preventDefault()
          void save()
        }
      }}
    >
      {selectedPreviewKind ? (
        <header className="flex h-[38px] flex-[0_0_38px] items-center justify-end gap-2 border-b border-border px-3">
          <ToggleGroup
            type="single"
            value={selectedViewMode}
            onValueChange={(value) => {
              if (value === 'source' || value === 'preview') changeViewMode(value)
            }}
            spacing={0}
            variant="outline"
            size="sm"
            aria-label={t('panes.files.fileView')}
            className="h-[28px] rounded-full border border-input bg-muted/20 p-0.5"
          >
            <Hint label={t('panes.files.preview')}>
              <span className="inline-flex">
                <ToggleGroupItem
                  value="preview"
                  aria-label={t('panes.files.preview')}
                  className="h-[22px] w-7 rounded-full p-0 data-[state=on]:bg-surface"
                >
                  <Eye />
                </ToggleGroupItem>
              </span>
            </Hint>
            <Hint label={t('panes.files.source')}>
              <span className="inline-flex">
                <ToggleGroupItem
                  value="source"
                  aria-label={t('panes.files.source')}
                  className="h-[22px] w-7 rounded-full p-0 data-[state=on]:bg-surface"
                >
                  <Code2 />
                </ToggleGroupItem>
              </span>
            </Hint>
          </ToggleGroup>
        </header>
      ) : null}
      <FilesEditorArea
        path={document.path}
        content={content}
        dirty={dirty}
        savedNotice={savedNotice}
        meta={document}
        image={null}
        previewKind={selectedPreviewKind}
        viewMode={selectedViewMode}
        root=""
        onOpenFile={context.openFile}
        onOpenExternal={context.openExternal}
        changeKind={null}
        opening={false}
        onChange={changeContent}
      />
    </div>
  )
}

export function mountTextDocument(
  container: HTMLElement,
  context: TabContext
): { dispose(): void } {
  if (!context.document) throw new Error('No document is open')
  const document = context.document
  let disposed = false
  let root: import('react-dom/client').Root | null = null
  void import('react-dom/client').then(({ createRoot }) => {
    if (disposed) return
    root = createRoot(container)
    root.render(
      <TooltipProvider>
        <TextDocumentView document={document} context={context} />
      </TooltipProvider>
    )
  })
  return {
    dispose() {
      disposed = true
      root?.unmount()
      root = null
    }
  }
}
