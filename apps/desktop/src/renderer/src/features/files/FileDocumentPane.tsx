import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Code2, Eye } from 'lucide-react'
import type { FileDocument } from '@shared/files'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Hint } from '@/features/hints/Hint'
import { FilesEditorArea } from './FilesEditorArea'
import { FilesEditorEmpty } from './FilesEmpty'
import { documentDraft, setDocumentDraft } from './document-drafts'
import { previewKind, type FileViewMode, type PreviewKind } from './file-preview'

interface FileDocumentPaneProps {
  path: string
  onOpenFile?: (path: string) => void
  onTitleChange?: (title: string) => void
  onDirtyChange?: (dirty: boolean) => void
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function FileDocumentPane({
  path,
  onOpenFile,
  onTitleChange,
  onDirtyChange
}: FileDocumentPaneProps): React.JSX.Element {
  const { t } = useTranslation()
  const [file, setFile] = useState<FileDocument | null>(null)
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState(true)
  const [savedNotice, setSavedNotice] = useState(false)
  const [viewModes, setViewModes] = useState<Record<PreviewKind, FileViewMode>>({
    markdown: 'source',
    mermaid: 'preview',
    svg: 'preview'
  })

  const dirty = content !== saved
  const selectedPreviewKind = path ? previewKind(path) : null
  const selectedViewMode: FileViewMode = selectedPreviewKind
    ? viewModes[selectedPreviewKind]
    : 'source'

  useEffect(() => {
    let cancelled = false
    setOpening(true)
    setError(null)
    setFile(null)
    setContent('')
    setSaved('')
    setSavedNotice(false)

    void window.odela.files
      .openDocument(path)
      .then((document) => {
        if (cancelled) return
        const saved = document.content ?? ''
        const draft = documentDraft(path)
        const restoreDraft = draft && draft.content !== draft.saved
        setFile(document)
        setContent(restoreDraft ? draft.content : saved)
        setSaved(restoreDraft ? draft.saved : saved)
        if (!restoreDraft) setDocumentDraft(path, { content: saved, saved })
        setOpening(false)
      })
      .catch((openError: unknown) => {
        if (cancelled) return
        setError(errorMessage(openError, t('panes.files.unableToOpenFile')))
        setOpening(false)
      })

    return () => {
      cancelled = true
    }
  }, [path, t])

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => {
    if (file) onTitleChange?.(file.name)
  }, [file, onTitleChange])

  function openRelative(target: string): void {
    if (!onOpenFile) return
    const normalized = target.replaceAll('\\', '/')
    if (normalized.startsWith('/') || /^[a-z]:\//i.test(normalized)) {
      onOpenFile(target)
      return
    }
    const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    const base = slash >= 0 ? path.slice(0, slash + 1) : ''
    onOpenFile(`${base}${target}`)
  }

  async function openExternal(url: string): Promise<void> {
    try {
      await window.odela.files.openExternal(url)
    } catch (externalError) {
      setError(errorMessage(externalError, t('panes.files.unableToOpenLink')))
    }
  }

  async function save(): Promise<void> {
    if (!file || file.image || !dirty) return
    try {
      await window.odela.files.writeDocument(path, content)
      setSaved(content)
      setDocumentDraft(path, { content, saved: content })
      setSavedNotice(true)
      setError(null)
    } catch (saveError) {
      setError(errorMessage(saveError, t('panes.files.unableToSaveFile')))
    }
  }

  function changeContent(next: string): void {
    setContent(next)
    setDocumentDraft(path, { content: next, saved })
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
      {error ? (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {file ? (
        <>
          <header className="flex h-[38px] flex-[0_0_38px] items-center gap-2 border-b border-border px-3">
            <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground" title={file.path}>
              {file.path}
            </span>
            {selectedPreviewKind ? (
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
            ) : null}
          </header>
          <FilesEditorArea
            path={file.path}
            content={content}
            dirty={dirty}
            savedNotice={savedNotice}
            meta={file}
            image={file.image ?? null}
            previewKind={selectedPreviewKind}
            viewMode={selectedViewMode}
            root=""
            onOpenFile={openRelative}
            onOpenExternal={(url) => void openExternal(url)}
            changeKind={null}
            opening={opening}
            onChange={changeContent}
          />
        </>
      ) : (
        <FilesEditorEmpty opening={opening} />
      )}
    </div>
  )
}
