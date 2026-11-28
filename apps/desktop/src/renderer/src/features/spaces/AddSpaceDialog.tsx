import { useEffect, useState, type FormEvent } from 'react'
import { FolderOpen, FolderPlus, Loader2 } from 'lucide-react'
import type { Space, SpaceHarness } from '@shared/spaces'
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
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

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

  const nameInvalid = error === '请填写 space 名称'
  const folderInvalid = error === '请选择 space 文件夹'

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

        <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
          <FieldGroup className="gap-4">
            <Field data-invalid={folderInvalid}>
              <FieldLabel htmlFor="space-folder">文件夹</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="space-folder"
                  value={folder}
                  placeholder="通过系统选择器选择一个文件夹"
                  readOnly
                  title={folder}
                  aria-invalid={folderInvalid}
                  className="font-mono text-xs"
                />
                {editing ? null : (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      variant="outline"
                      size="sm"
                      disabled={picking || saving}
                      onClick={() => void chooseFolder()}
                    >
                      {picking ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <FolderOpen data-icon="inline-start" />
                      )}
                      选择
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <FieldDescription className="text-xs">
                {editing
                  ? '文件夹创建后不可更改。'
                  : '只能通过系统选择器添加，renderer 不能自行填写路径。'}
              </FieldDescription>
            </Field>

            <Field data-invalid={nameInvalid}>
              <FieldLabel htmlFor="space-name">名称</FieldLabel>
              <Input
                id="space-name"
                value={name}
                maxLength={80}
                autoFocus
                placeholder="例如 odela desktop"
                aria-invalid={nameInvalid}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>

            <FieldSet>
              <FieldLegend variant="label">Harness</FieldLegend>
              <ToggleGroup
                type="single"
                value={harness}
                onValueChange={(value) => {
                  if (value === 'omp' || value === 'pi') setHarness(value)
                }}
                variant="outline"
                className="grid w-full grid-cols-2"
                spacing={2}
              >
                {HARNESSES.map((option) => (
                  <ToggleGroupItem key={option.value} value={option.value} className="justify-center">
                    {option.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </FieldSet>

            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </FieldGroup>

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
              {saving ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
              {editing ? '保存' : '创建 space'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
