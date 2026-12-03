import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

export function RenameSessionDialog({
  open,
  onOpenChange,
  value,
  onValueChange,
  onSave
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string
  onValueChange: (value: string) => void
  onSave: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('session.rename.title')}</DialogTitle>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="session-title" className="sr-only">
              {t('session.rename.label')}
            </FieldLabel>
            <Input
              id="session-title"
              value={value}
              onChange={(event) => onValueChange(event.target.value)}
              placeholder={t('session.rename.placeholder')}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  onSave()
                }
              }}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('session.rename.cancel')}</Button>
          <Button disabled={!value.trim()} onClick={onSave}>{t('session.rename.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
