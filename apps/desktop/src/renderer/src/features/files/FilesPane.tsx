import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  PanelLeft,
  Pencil,
  RefreshCw,
  Save,
  Trash2
} from 'lucide-react'
import type { FileMetadata, GitStatus } from '@shared/files'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { cn } from 'cn'
import { FileActionDialog, type FileAction } from './FileActionDialog'

const FileEditor = lazy(() =>
  import('./FileEditor').then((module) => ({ default: module.FileEditor }))
)
import { FileTree, type RevealTarget } from './FileTree'

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function directoryOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

export function FilesPane({
  root,
  onTitleChange
}: {
  root: string
  onTitleChange?: (title: string) => void
}): React.JSX.Element {
  const [selected, setSelected] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState('')
  const [focusDir, setFocusDir] = useState('')
  const [reveal, setReveal] = useState<RevealTarget | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [status, setStatus] = useState<GitStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const [meta, setMeta] = useState<FileMetadata | null>(null)
  const openRequest = useRef(0)
  const paneRef = useRef<HTMLDivElement>(null)
  const [treeOpen, setTreeOpen] = useState(true)
  const [wide, setWide] = useState(true)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [fileAction, setFileAction] = useState<{ kind: FileAction; path: string } | null>(null)
  const pendingAction = useRef<(() => void) | null>(null)

  const dirty = content !== saved
  const statusByPath = useMemo(
    () =>
      new Map((status?.isRepo ? status.files : []).map((file) => [file.path, file] as const)),
    [status]
  )
  const selectedStatus = selected ? statusByPath.get(selected) : undefined

  useEffect(() => {
    openRequest.current += 1
    setSelected(null)
    setContent('')
    setSaved('')
    setFocusDir('')
    setReveal(null)
    setError(null)
    setMeta(null)
    setOpening(false)
  }, [root])

  useEffect(() => {
    const name = selected?.split('/').filter(Boolean).pop()
    onTitleChange?.(name ?? 'Files')
  }, [onTitleChange, selected])

  useEffect(() => {
    const element = paneRef.current
    if (!element) return
    const update = (): void => setWide(element.getBoundingClientRect().width >= 560)
    const observer = new ResizeObserver(update)
    observer.observe(element)
    update()
    return () => observer.disconnect()
  }, [root])

  useEffect(() => {
    if (!selected) {
      setTreeOpen(true)
      return
    }
    if (!wide) setTreeOpen(false)
  }, [selected, wide])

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

  function guard(action: () => void): void {
    if (content === saved) {
      action()
      return
    }
    pendingAction.current = action
    setDiscardOpen(true)
  }

  function cancelDiscard(): void {
    pendingAction.current = null
    setDiscardOpen(false)
  }

  function discardAndContinue(): void {
    const action = pendingAction.current
    pendingAction.current = null
    setDiscardOpen(false)
    action?.()
  }

  async function openNow(path: string): Promise<void> {
    const request = openRequest.current + 1
    openRequest.current = request
    setOpening(true)
    try {
      const file = await window.odela.files.read(root, path)
      const info = await window.odela.files.metadata(root, file.path).catch(() => null)
      if (request !== openRequest.current) return
      setSelected(file.path)
      setContent(file.content)
      setSaved(file.content)
      setMeta(info)
      setFocusDir(directoryOf(path))
      setError(null)
    } catch (openError) {
      if (request === openRequest.current) setError(errorMessage(openError, '无法打开文件'))
    } finally {
      if (request === openRequest.current) setOpening(false)
    }
  }

  function open(path: string): void {
    if (path === selected) return
    guard(() => void openNow(path))
  }

  async function save(): Promise<void> {
    if (!selected || !dirty) return
    try {
      await window.odela.files.write(root, selected, content)
      setSaved(content)
      setError(null)
      setMeta(await window.odela.files.metadata(root, selected).catch(() => null))
      setRefreshToken((token) => token + 1)
    } catch (saveError) {
      setError(errorMessage(saveError, '无法保存文件'))
    }
  }

  async function refreshNow(): Promise<void> {
    setRefreshToken((token) => token + 1)
    if (!selected) return
    try {
      const file = await window.odela.files.read(root, selected)
      setContent(file.content)
      setSaved(file.content)
      setError(null)
    } catch (refreshError) {
      setSelected(null)
      setContent('')
      setSaved('')
      setError(errorMessage(refreshError, '无法刷新文件'))
    }
  }

  function requestRefresh(): void {
    guard(() => void refreshNow())
  }

  function fileActionDone(target?: string): void {
    const action = fileAction
    setFileAction(null)
    setRefreshToken((token) => token + 1)
    if (!action) return
    if (action.kind === 'delete') {
      if (selected === action.path) {
        setSelected(null)
        setContent('')
        setSaved('')
      }
      setFocusDir(directoryOf(action.path))
      return
    }
    if (!target) return
    if (action.kind === 'create-directory') {
      setFocusDir(target)
      setReveal((current) => ({ path: target, token: (current?.token ?? 0) + 1 }))
      return
    }
    void openNow(target)
  }

  function navigate(path: string): void {
    setFocusDir(path)
    setReveal((current) => ({ path, token: (current?.token ?? 0) + 1 }))
  }

  const breadcrumbPath = selected ?? focusDir
  const segments = breadcrumbPath ? breadcrumbPath.split('/') : []
  const rootName = root.split('/').filter(Boolean).pop() ?? root
  const rootBadge = status?.isRepo ? status.files.length : 0

  if (!root) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        先选择左侧一个会话，Files 会使用该会话的 workspace。
      </div>
    )
  }

  return (
    <div
      ref={paneRef}
      className="flex h-full w-full min-w-0 flex-col overflow-hidden"
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
          event.preventDefault()
          void save()
        }
      }}
    >
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border px-2">
        <nav className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-xs text-muted-foreground">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-auto max-w-32 shrink-0 gap-1 rounded px-1 py-0.5 text-xs font-normal"
            onClick={() => navigate('')}
          >
            <Folder data-icon="inline-start" />
            <span className="max-w-32 truncate">{rootName}</span>
          </Button>
          {segments.map((segment, index) => {
            const path = segments.slice(0, index + 1).join('/')
            const last = index === segments.length - 1
            if (last && selected) {
              return (
                <span key={path} className="flex shrink-0 items-center gap-0.5">
                  <ChevronRight className="size-3 shrink-0" />
                  <FileText className="size-3.5 shrink-0" />
                  <span className="max-w-48 truncate text-foreground">{segment}</span>
                </span>
              )
            }
            return (
              <span key={path} className="flex shrink-0 items-center gap-0.5">
                <ChevronRight className="size-3 shrink-0" />
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="h-auto max-w-48 truncate rounded px-1 py-0.5 text-xs font-normal"
                  onClick={() => navigate(path)}
                >
                  {segment}
                </Button>
              </span>
            )
          })}
        </nav>
        {rootBadge > 0 ? (
          <Badge variant="secondary" className="shrink-0 text-[10px]">
            {rootBadge} 变更
          </Badge>
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={treeOpen ? '隐藏文件树' : '显示文件树'}
          title={treeOpen ? '隐藏文件树' : '显示文件树'}
          onClick={() => setTreeOpen((open) => !open)}
        >
          <PanelLeft />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="新建">
              <FilePlus2 />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => setFileAction({ kind: 'create-file', path: focusDir })}>
                <FilePlus2 />
                新建文件
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setFileAction({ kind: 'create-directory', path: focusDir })}
              >
                <FolderPlus />
                新建文件夹
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                disabled={!selected}
                onSelect={() => selected && setFileAction({ kind: 'rename', path: selected })}
              >
                <Pencil />
                重命名
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!selected}
                onSelect={() => selected && setFileAction({ kind: 'delete', path: selected })}
              >
                <Trash2 />
                删除
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon-sm" aria-label="刷新" onClick={requestRefresh}>
          <RefreshCw />
        </Button>
        <Button
          size="sm"
          className="h-7 gap-1.5 px-2 text-xs"
          disabled={!dirty}
          onClick={() => void save()}
        >
          <Save data-icon="inline-start" />
          保存
        </Button>
      </div>

      {error ? (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1">
        <div
          className={cn(
            'shrink-0 overflow-y-auto border-r border-border',
            treeOpen ? 'w-52' : 'hidden'
          )}
        >
          <FileTree
            root={root}
            selected={selected}
            statusByPath={statusByPath}
            refreshToken={refreshToken}
            reveal={reveal}
            onOpen={open}
            onDirectory={setFocusDir}
            onError={setError}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          {selected ? (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                  加载编辑器…
                </div>
              }
            >
              <FileEditor
                path={selected}
                content={content}
                dirty={dirty}
                meta={meta}
                changeKind={selectedStatus?.kind ?? null}
                opening={opening}
                onChange={setContent}
              />
            </Suspense>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center text-muted-foreground">
              <FileText className="size-5" />
              <p className="text-sm">选择文件预览</p>
              <p className="text-xs">选择文件打开预览；⌘/Ctrl+S 保存会写回 workspace。</p>
            </div>
          )}
        </div>
      </div>

      {fileAction ? (
        <FileActionDialog
          root={root}
          action={fileAction.kind}
          path={fileAction.path}
          onClose={() => setFileAction(null)}
          onDone={fileActionDone}
        />
      ) : null}

      <Dialog
        open={discardOpen}
        onOpenChange={(open) => {
          if (!open) cancelDiscard()
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>放弃未保存的修改？</DialogTitle>
            <DialogDescription>
              {selected ?? '当前文件'} 有未保存的修改，继续后会丢失这些修改。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={cancelDiscard}>
              取消
            </Button>
            <Button variant="destructive" onClick={discardAndContinue}>
              放弃修改
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
