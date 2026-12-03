import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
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
import { Hint } from '@/features/hints/Hint'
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
  const { t } = useTranslation()
  const editing = space !== null
  const [name, setName] = useState('')
  const [harness, setHarness] = useState<SpaceHarness>('omp')
  const [folder, setFolder] = useState('')
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{ text: string; field?: 'name' | 'folder' } | null>(null)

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
      setError({
        text:
          pickError instanceof Error ? pickError.message : t('spaces.form.error.pickerFailed')
      })
    } finally {
      setPicking(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError({ text: t('spaces.form.error.nameRequired'), field: 'name' })
      return
    }
    if (!editing && !folder) {
      setError({ text: t('spaces.form.error.folderRequired'), field: 'folder' })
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
      setError({
        text: saveError instanceof Error ? saveError.message : t('spaces.form.error.saveFailed')
      })
    } finally {
      setSaving(false)
    }
  }

  const nameInvalid = error?.field === 'name'
  const folderInvalid = error?.field === 'folder'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderPlus className="size-4" />
            {editing ? t('spaces.form.titleEdit') : t('spaces.form.titleAdd')}
          </DialogTitle>
          <DialogDescription>{t('spaces.form.description')}</DialogDescription>
        </DialogHeader>

        <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
          <FieldGroup className="gap-4">
            <Field data-invalid={folderInvalid}>
              <FieldLabel htmlFor="space-folder">{t('spaces.form.folderLabel')}</FieldLabel>
              <InputGroup>
                <Hint label={folder}>
                  <span className="flex min-w-0 flex-1">
                    <InputGroupInput
                      id="space-folder"
                      value={folder}
                      placeholder={t('spaces.form.folderPlaceholder')}
                      readOnly
                      aria-invalid={folderInvalid}
                      className="font-mono text-xs"
                    />
                  </span>
                </Hint>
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
                      {t('spaces.form.choose')}
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <FieldDescription className="text-xs">
                {editing
                  ? t('spaces.form.folderLocked')
                  : t('spaces.form.folderPickerOnly')}
              </FieldDescription>
            </Field>

            <Field data-invalid={nameInvalid}>
              <FieldLabel htmlFor="space-name">{t('spaces.form.nameLabel')}</FieldLabel>
              <Input
                id="space-name"
                value={name}
                maxLength={80}
                autoFocus
                placeholder={t('spaces.form.namePlaceholder')}
                aria-invalid={nameInvalid}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>

            <FieldSet>
              <FieldLegend variant="label">{t('spaces.form.harnessLabel')}</FieldLegend>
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
                <AlertDescription>{error.text}</AlertDescription>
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
              {t('spaces.cancel')}
            </Button>
            <Button type="submit" disabled={saving || picking}>
              {saving ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
              {editing ? t('spaces.form.save') : t('spaces.form.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
