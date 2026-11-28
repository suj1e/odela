import { useState } from 'react'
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
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

export type FileAction = 'create-file' | 'create-directory' | 'rename' | 'delete'

interface FileActionDialogProps {
  root: string
  action: FileAction
  /** Directory for create, current path for rename/delete. */
  path: string
  onClose: () => void
  onDone: (path?: string) => void
}

function joinPath(directory: string, name: string): string {
  return directory ? `${directory}/${name}` : name
}

function parentOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

export function FileActionDialog({
  root,
  action,
  path,
  onClose,
  onDone
}: FileActionDialogProps): React.JSX.Element {
  const isCreate = action === 'create-file' || action === 'create-directory'
  const [name, setName] = useState(isCreate ? '' : baseName(path))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      if (action === 'create-file') {
        const target = joinPath(path, name.trim())
        await window.odela.files.createFile(root, target)
        onDone(target)
      } else if (action === 'create-directory') {
        const target = joinPath(path, name.trim())
        await window.odela.files.createDirectory(root, target)
        onDone(target)
      } else if (action === 'rename') {
        const target = joinPath(parentOf(path), name.trim())
        await window.odela.files.rename(root, path, target)
        onDone(target)
      } else {
        await window.odela.files.remove(root, path)
        onDone()
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  const valid =
    action === 'delete' ||
    Boolean(name.trim() && !name.includes('/') && !name.includes('\\'))

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {action === 'create-file'
              ? '新建文件'
              : action === 'create-directory'
                ? '新建文件夹'
                : action === 'rename'
                  ? '重命名'
                  : '删除'}
          </DialogTitle>
          <DialogDescription className="truncate">{path || root}</DialogDescription>
        </DialogHeader>

        {action === 'delete' ? (
          <p className="text-sm text-muted-foreground">
            删除 <span className="font-mono text-foreground">{path}</span>？目录必须为空。
          </p>
        ) : (
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="file-action-name">名称</FieldLabel>
              <Input
                id="file-action-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && valid) void submit()
                }}
                autoFocus
              />
            </Field>
          </FieldGroup>
        )}

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            取消
          </Button>
          <Button
            variant={action === 'delete' ? 'destructive' : 'default'}
            disabled={!valid || busy}
            onClick={() => void submit()}
          >
            {action === 'delete' ? '删除' : '确定'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
