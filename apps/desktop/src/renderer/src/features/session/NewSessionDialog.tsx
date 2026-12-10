import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FolderOpen, Loader2 } from 'lucide-react'
import { cn } from 'cn'
import { AGENT_LABELS } from '@shared/agents'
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { HarnessMark } from '@/features/harness/HarnessMark'

const HARNESS = 'pi' as const

export function NewSessionDialog({
  open,
  onOpenChange,
  defaultCwd,
  onCreated
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultCwd: string
  onCreated: (session: SessionSummary) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [cwd, setCwd] = useState(defaultCwd)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
        HARNESS,
        cwd.trim(),
        undefined,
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

  const harnessLabel = (
    <span className="flex items-center gap-2">
      <HarnessMark harness={HARNESS} className="size-4 shrink-0" />
      {AGENT_LABELS[HARNESS]}
    </span>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{t('session.new.title')}</DialogTitle>
          <DialogDescription>{t('session.new.description')}</DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="session-harness">{t('session.new.harness')}</FieldLabel>
            <Select defaultValue={HARNESS}>
              <SelectTrigger id="session-harness" className="w-full">
                <SelectValue>{harnessLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={HARNESS}>{harnessLabel}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="session-cwd">{t('session.new.folder')}</FieldLabel>
            <Button
              id="session-cwd"
              type="button"
              variant="outline"
              disabled={picking || busy}
              onClick={() => void chooseFolder()}
              className="h-11 w-full justify-start gap-2.5"
            >
              <FolderOpen data-icon="inline-start" />
              <span
                title={cwd || undefined}
                className={cn(
                  'min-w-0 flex-1 truncate text-left font-mono text-xs',
                  !cwd && 'text-muted-foreground'
                )}
              >
                {cwd || t('session.new.folderPlaceholder')}
              </span>
              {picking ? (
                <Loader2 data-icon="inline-end" className="animate-spin" />
              ) : (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t('session.new.choose')}
                </span>
              )}
            </Button>
          </Field>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('session.new.cancel')}
          </Button>
          <Button disabled={busy || picking || !cwd.trim()} onClick={() => void create()}>
            {busy ? t('session.new.creating') : t('session.new.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
