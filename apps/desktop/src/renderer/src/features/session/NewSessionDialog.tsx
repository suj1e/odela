import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
import { Hint } from '@/features/hints/Hint'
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
  const { t } = useTranslation()
  const [harness, setHarness] = useState<'omp' | 'pi'>(defaultHarness)
  const [cwd, setCwd] = useState(defaultCwd)
  const [model, setModel] = useState('')
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) setHarness(defaultHarness)
  }, [open, defaultHarness])

  useEffect(() => {
    if (open) setCwd(defaultCwd)
  }, [open, defaultCwd])

  async function chooseFolder(): Promise<void> {
    setPicking(true)
    setError(null)
    try {
      const picked = await window.odela.spaces.pickFolder()
      if (picked) setCwd(picked)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('session.new.pickFailed'))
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
      setError(reason instanceof Error ? reason.message : t('session.new.createFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('session.new.title')}</DialogTitle>
          <DialogDescription>{t('session.new.description')}</DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel>{t('session.new.harness')}</FieldLabel>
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
            <FieldLabel htmlFor="session-cwd">{t('session.new.folder')}</FieldLabel>
            <InputGroup>
              <Hint label={cwd}>
                <span className="flex min-w-0 flex-1">
                  <InputGroupInput
                    id="session-cwd"
                    value={cwd}
                    readOnly
                    placeholder={t('session.new.folderPlaceholder')}
                    className="font-mono text-xs"
                  />
                </span>
              </Hint>
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  variant="outline"
                  size="sm"
                  disabled={picking || busy}
                  onClick={() => void chooseFolder()}
                >
                  {picking ? <Loader2 className="animate-spin" /> : <FolderOpen data-icon="inline-start" />}
                  {t('session.new.choose')}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </Field>
          <Field>
            <FieldLabel htmlFor="session-model">{t('session.new.model')}</FieldLabel>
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
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('session.new.cancel')}</Button>
          <Button disabled={busy || picking || !cwd.trim()} onClick={() => void create()}>
            {busy ? t('session.new.creating') : t('session.new.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
