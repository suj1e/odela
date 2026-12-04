import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { imageMimeType, type FileImage, type FileMetadata, type GitStatus } from '@shared/files'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { cn } from 'cn'
import type { FilesOpenRequest } from './open-request'
import { FilesEditorArea } from './FilesEditorArea'
import { FilesWorkspaceEmpty } from './FilesEmpty'
import { FilesToolbar } from './FilesToolbar'
import { FileTree, type RevealTarget } from './FileTree'
import { previewKind, type FileViewMode, type PreviewKind } from './file-preview'

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function directoryOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

export function FilesPane({
  root,
  active = false,
  openFileRequest,
  onOpenFileRequestHandled,
  onTitleChange
}: {
  root: string
  active?: boolean
  openFileRequest?: FilesOpenRequest | null
  onOpenFileRequestHandled?: (token: number) => void
  onTitleChange?: (title: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState('')
  const [savedNotice, setSavedNotice] = useState(false)
  const [focusDir, setFocusDir] = useState('')
  const [reveal, setReveal] = useState<RevealTarget | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [treeReset, setTreeReset] = useState(0)
  const [status, setStatus] = useState<GitStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const [meta, setMeta] = useState<FileMetadata | null>(null)
  const [image, setImage] = useState<FileImage | null>(null)
  const [viewModes, setViewModes] = useState<Record<PreviewKind, FileViewMode>>({
    markdown: 'source',
    mermaid: 'preview',
    svg: 'preview'
  })
  const [treeOpen, setTreeOpen] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [pendingOpen, setPendingOpen] = useState<{ path: string; token?: number } | null>(null)
  const openRequest = useRef(0)
  const previousActive = useRef(active)
  const handledOpenRequest = useRef<number | null>(null)
  const previousRoot = useRef<string | null>(null)
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selected

  const dirty = content !== saved
  const statusByPath = useMemo(
    () =>
      new Map((status?.isRepo ? status.files : []).map((file) => [file.path, file] as const)),
    [status]
  )
  const selectedStatus = selected ? statusByPath.get(selected) : undefined
  const selectedPreviewKind = selected ? previewKind(selected) : null
  const selectedViewMode: FileViewMode = selectedPreviewKind
    ? viewModes[selectedPreviewKind]
    : 'source'
  const breadcrumbPath = selected ?? focusDir
  const rootName = root.split('/').filter(Boolean).pop() ?? root
  useEffect(() => {
    if (previousRoot.current === root) return
    previousRoot.current = root
    openRequest.current += 1
    setSelected(null)
    setContent('')
    setSaved('')
    setSavedNotice(false)
    setFocusDir('')
    setReveal(null)
    setError(null)
    setMeta(null)
    setImage(null)
    setOpening(false)
  }, [root])

  useEffect(() => {
    const request = openFileRequest
    if (!request || handledOpenRequest.current === request.token) return
    if (request.root !== root) {
      onOpenFileRequestHandled?.(request.token)
      return
    }
    handledOpenRequest.current = request.token
    requestOpen(request.path, request.token)
  }, [openFileRequest, root])

  useEffect(() => {
    const name = selected?.split('/').filter(Boolean).pop()
    onTitleChange?.(name ?? t('panes.tabs.files'))
  }, [onTitleChange, selected, t])

  useEffect(() => {
    if (!root) {
      setStatus(null)
      return
    }
    let cancelled = false
    window.odela.files
      .gitStatus(root)
      .then((next) => {
        if (!cancelled) setStatus(next)
      })
      .catch(() => {
        if (!cancelled) setStatus(null)
      })
    return () => {
      cancelled = true
    }
  }, [root, refreshToken])

  function clearSelection(): void {
    setSelected(null)
    setContent('')
    setSaved('')
    setSavedNotice(false)
    setMeta(null)
    setImage(null)
  }

  async function openNow(path: string): Promise<void> {
    const request = openRequest.current + 1
    openRequest.current = request
    setOpening(true)
    try {
      const kind = previewKind(path)
      if (kind === 'svg') {
        const [file, info] = await Promise.all([
          window.odela.files.read(root, path),
          window.odela.files.metadata(root, path).catch(() => null)
        ])
        if (request !== openRequest.current) return
        setSelected(file.path)
        setImage(null)
        setContent(file.content)
        setSaved(file.content)
        setSavedNotice(false)
        setMeta(info)
        setFocusDir(directoryOf(path))
        setError(null)
        return
      }

      if (imageMimeType(path)) {
        const picture = await window.odela.files.readImage(root, path)
        const info = await window.odela.files.metadata(root, picture.path).catch(() => null)
        if (request !== openRequest.current) return
        setSelected(picture.path)
        setImage(picture)
        setContent('')
        setSaved('')
        setSavedNotice(false)
        setMeta(info)
        setFocusDir(directoryOf(path))
        setError(null)
        return
      }

      const file = await window.odela.files.read(root, path)
      const info = await window.odela.files.metadata(root, file.path).catch(() => null)
      if (request !== openRequest.current) return
      setSelected(file.path)
      setImage(null)
      setContent(file.content)
      setSaved(file.content)
      setSavedNotice(false)
      setMeta(info)
      setFocusDir(directoryOf(path))
      setError(null)
    } catch (openError) {
      if (request === openRequest.current) setError(errorMessage(openError, t('panes.files.unableToOpenFile')))
    } finally {
      if (request === openRequest.current) setOpening(false)
    }
  }

  function requestOpen(path: string, token?: number): void {
    if (path === selectedRef.current) {
      if (token) onOpenFileRequestHandled?.(token)
      return
    }
    if (dirty && selectedRef.current) {
      setPendingOpen({ path, token })
      return
    }
    void openNow(path).finally(() => {
      if (token) onOpenFileRequestHandled?.(token)
    })
  }

  function open(path: string): void {
    requestOpen(path)
  }

  function finishPendingOpen(discard: boolean): void {
    const request = pendingOpen
    if (!request) return
    setPendingOpen(null)
    if (!discard) {
      if (request.token) onOpenFileRequestHandled?.(request.token)
      return
    }
    void openNow(request.path).finally(() => {
      if (request.token) onOpenFileRequestHandled?.(request.token)
    })
  }

  function revealDirectory(path: string): void {
    clearSelection()
    setFocusDir(path)
    setTreeReset((token) => token + 1)
    setReveal((current) => ({ path, token: (current?.token ?? 0) + 1 }))
  }

  async function save(): Promise<void> {
    if (!selected || (image && !previewKind(selected)) || !dirty) return
    try {
      await window.odela.files.write(root, selected, content)
      setSaved(content)
      setSavedNotice(true)
      setError(null)
      setMeta(await window.odela.files.metadata(root, selected).catch(() => null))
      setRefreshToken((token) => token + 1)
    } catch (saveError) {
      setError(errorMessage(saveError, t('panes.files.unableToSaveFile')))
    }
  }

  async function refreshNow(): Promise<void> {
    if (refreshing) return
    setRefreshing(true)
    setRefreshToken((token) => token + 1)
    try {
      if (selected) {
        const path = selected
        const request = openRequest.current + 1
        openRequest.current = request
        if (previewKind(path) === 'svg') {
          const [file, info] = await Promise.all([
            dirty ? null : window.odela.files.read(root, path),
            window.odela.files.metadata(root, path).catch(() => null)
          ])
          if (request !== openRequest.current) return
          setImage(null)
          setMeta(info)
          if (file) {
            setContent(file.content)
            setSaved(file.content)
            setSavedNotice(false)
          }
        } else if (imageMimeType(path)) {
          const picture = await window.odela.files.readImage(root, path)
          if (request !== openRequest.current) return
          setImage(picture)
          setMeta(await window.odela.files.metadata(root, path).catch(() => null))
        } else if (!dirty) {
          const file = await window.odela.files.read(root, path)
          if (request !== openRequest.current) return
          setContent(file.content)
          setSaved(file.content)
          setSavedNotice(false)
          setMeta(await window.odela.files.metadata(root, path).catch(() => null))
        }
      }
      setError(null)
    } catch (refreshError) {
      setError(errorMessage(refreshError, t('panes.files.unableToRefreshFile')))
    } finally {
      setTimeout(() => setRefreshing(false), 450)
    }
  }

  useEffect(() => {
    if (!active) {
      previousActive.current = false
      return
    }
    if (previousActive.current) return
    previousActive.current = true
    void refreshNow()
    // refreshNow is intentionally read from the current activation render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  async function revealSelection(): Promise<void> {
    try {
      await window.odela.files.reveal(root, selected ?? focusDir)
    } catch (revealError) {
      setError(errorMessage(revealError, t('panes.files.unableToReveal')))
    }
  }

  function changeViewMode(mode: FileViewMode): void {
    if (!selectedPreviewKind) return
    setViewModes((current) => ({ ...current, [selectedPreviewKind]: mode }))
  }

  async function openExternal(url: string): Promise<void> {
    try {
      await window.odela.files.openExternal(url)
    } catch (externalError) {
      setError(errorMessage(externalError, t('panes.files.unableToOpenLink')))
    }
  }

  function changeContent(next: string): void {
    setContent(next)
    setSavedNotice(false)
  }

  if (!root) return <FilesWorkspaceEmpty />

  return (
    <>
      <div
        className="flex h-full w-full min-w-0 flex-col overflow-hidden"
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
            event.preventDefault()
            void save()
          }
        }}
      >
        <FilesToolbar
          rootName={rootName}
          path={breadcrumbPath}
          previewKind={selectedPreviewKind}
          viewMode={selectedViewMode}
          onViewModeChange={changeViewMode}
          treeOpen={treeOpen}
          refreshing={refreshing}
          onRoot={() => revealDirectory('')}
          onNavigate={revealDirectory}
          onToggleTree={() => setTreeOpen((open) => !open)}
          onRefresh={() => void refreshNow()}
          onReveal={() => void revealSelection()}
        />

        {error ? (
          <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <FilesEditorArea
              path={selected}
              content={content}
              dirty={dirty}
              savedNotice={savedNotice}
              meta={meta}
              image={image}
              previewKind={selectedPreviewKind}
              viewMode={selectedViewMode}
              root={root}
              onOpenFile={open}
              onOpenExternal={(url) => void openExternal(url)}
              changeKind={selectedStatus?.kind ?? null}
              opening={opening}
              onChange={changeContent}
            />
          </div>

          <aside
            className={cn(
              'h-full w-[305px] flex-[0_0_305px] overflow-hidden border-l border-border bg-muted/20',
              !treeOpen && 'hidden'
            )}
          >
            <FileTree
              root={root}
              selected={selected}
              statusByPath={statusByPath}
              refreshToken={refreshToken}
              searchReset={treeReset}
              reveal={reveal}
              onOpen={open}
              onDirectory={setFocusDir}
              onError={setError}
            />
          </aside>
        </div>
      </div>
      <Dialog
        open={pendingOpen !== null}
        onOpenChange={(next) => {
          if (!next) finishPendingOpen(false)
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t('panes.files.unsavedTitle')}</DialogTitle>
            <DialogDescription>{t('panes.files.unsavedDescription')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => finishPendingOpen(false)}>
              {t('panes.files.keepEditing')}
            </Button>
            <Button variant="destructive" onClick={() => finishPendingOpen(true)}>
              {t('panes.files.discardChanges')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
