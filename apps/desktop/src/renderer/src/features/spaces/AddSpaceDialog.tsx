import { useEffect, useState, type FormEvent } from 'react'
import { Check, FolderOpen, FolderPlus, Loader2 } from 'lucide-react'
import type { Space, SpaceHarness } from '@shared/spaces'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const HARNESSES: { value: SpaceHarness; label: string }[] = [
  { value: 'omp', label: 'OMP' },
  { value: 'pi', label: 'Pi' }
]

export function AddSpaceDialog({
  open,
  onOpenChange,
  space = null,
  onSaved
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  space?: Space | null
  onSaved?: (space: Space) => void
}): React.JSX.Element {
  const editing = space !== null
  const [name, setName] = useState('')
  const [harness, setHarness] = useState<SpaceHarness>('omp')
  const [folder, setFolder] = useState('')
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName(space?.name ?? '')
    setHarness(space?.harness ?? 'omp')
    setFolder(space?.folder ?? '')
    setError(null)
    setPicking(false)
    setSaving(false)
  }, [open, space])

  async function chooseFolder(): Promise<void> {
    setPicking(true)
    setError(null)
    try {
      const picked = await window.odela.spaces.pickFolder()
      if (picked) setFolder(picked)
    } catch (pickError) {
      setError(pickError instanceof Error ? pickError.message : '无法打开文件夹选择器')
    } finally {
      setPicking(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('请填写 space 名称')
      return
    }
    if (!editing && !folder) {
      setError('请选择 space 文件夹')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const saved = space
        ? await window.odela.spaces.update(space.id, { name: trimmed, harness })
        : await window.odela.spaces.create({ name: trimmed, harness, folder })
      onSaved?.(saved)
      onOpenChange(false)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存 space 失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderPlus className="size-4" />
            {editing ? '编辑 space' : '添加 space'}
          </DialogTitle>
          <DialogDescription>
            space 把本地文件夹和 harness 绑定在一起；会话只按文件夹与 harness 匹配。
          </DialogDescription>
        </DialogHeader>

        <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-2">
            <Label htmlFor="space-folder">文件夹</Label>
            <div className="flex gap-2">
              <Input
                id="space-folder"
                value={folder}
                placeholder="通过系统选择器选择一个文件夹"
                readOnly
                title={folder}
                className="font-mono text-xs"
              />
              {editing ? null : (
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0 gap-1.5"
                  disabled={picking || saving}
                  onClick={() => void chooseFolder()}
                >
                  {picking ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <FolderOpen />
                  )}
                  选择
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {editing ? '文件夹创建后不可更改。' : '只能通过系统选择器添加，renderer 不能自行填写路径。'}
            </p>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="space-name">名称</Label>
            <Input
              id="space-name"
              value={name}
              maxLength={80}
              autoFocus
              placeholder="例如 odela desktop"
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="grid gap-2">
            <Label>Harness</Label>
            <div className="grid grid-cols-2 gap-2">
              {HARNESSES.map((option) => {
                const active = harness === option.value
                return (
                  <Button
                    key={option.value}
                    type="button"
                    variant={active ? 'secondary' : 'outline'}
                    className="h-auto justify-center gap-2 px-3 py-2"
                    aria-pressed={active}
                    onClick={() => setHarness(option.value)}
                  >
                    <span className="text-sm font-medium">{option.label}</span>
                    {active ? <Check className="size-3.5" /> : null}
                  </Button>
                )
              })}
            </div>
          </div>

          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button type="submit" disabled={saving || picking}>
              {saving ? <Loader2 className="animate-spin" /> : null}
              {editing ? '保存' : '创建 space'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
