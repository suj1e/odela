import { useState } from 'react'
import { FolderOpen, Loader2 } from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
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
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export function NewSessionDialog({
  open,
  onOpenChange,
  defaultCwd,
  defaultHarness,
  onCreated
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultCwd: string
  defaultHarness: 'omp' | 'pi'
  onCreated: (session: SessionSummary) => void
}): React.JSX.Element {
  const [harness, setHarness] = useState<'omp' | 'pi'>(defaultHarness)
  const [cwd, setCwd] = useState(defaultCwd)
  const [model, setModel] = useState('')
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function chooseFolder(): Promise<void> {
    setPicking(true)
    setError(null)
    try {
      const picked = await window.odela.spaces.pickFolder()
      if (picked) setCwd(picked)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法打开文件夹选择器')
    } finally {
      setPicking(false)
    }
  }

  async function create(): Promise<void> {
    if (!cwd.trim()) return
    setBusy(true)
    setError(null)
    try {
      const session = await window.odela.core.createSession(
        harness,
        cwd.trim(),
        model.trim() || undefined,
        'always-ask'
      )
      onCreated(session)
      onOpenChange(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法创建会话')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>新建会话</DialogTitle>
          <DialogDescription>选择 harness 和工作目录，core 会创建新的 native session。</DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel>Harness</FieldLabel>
            <ToggleGroup
              type="single"
              value={harness}
              onValueChange={(value) => value && setHarness(value as 'omp' | 'pi')}
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="omp">OMP</ToggleGroupItem>
              <ToggleGroupItem value="pi">Pi</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Field>
            <FieldLabel htmlFor="session-cwd">文件夹</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id="session-cwd"
                value={cwd}
                readOnly
                placeholder="通过系统选择器选择文件夹"
                title={cwd}
                className="font-mono text-xs"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  variant="outline"
                  size="sm"
                  disabled={picking || busy}
                  onClick={() => void chooseFolder()}
                >
                  {picking ? <Loader2 className="animate-spin" /> : <FolderOpen data-icon="inline-start" />}
                  选择
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </Field>
          <Field>
            <FieldLabel htmlFor="session-model">模型（可选）</FieldLabel>
            <Input
              id="session-model"
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="provider/model"
            />
          </Field>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button disabled={busy || picking || !cwd.trim()} onClick={() => void create()}>
            {busy ? '创建中…' : '创建会话'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
