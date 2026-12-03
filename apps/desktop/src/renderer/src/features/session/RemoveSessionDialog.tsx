import { useTranslation } from 'react-i18next'
import type { SessionSummary } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

export function RemoveSessionDialog({
  open,
  session,
  onOpenChange,
  onRemove
}: {
  open: boolean
  session: SessionSummary | null
  onOpenChange: (open: boolean) => void
  onRemove: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('session.remove.title')}</DialogTitle>
          <DialogDescription>
            {session ? t('session.remove.description', { title: session.title || session.cwd }) : ''}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('session.remove.cancel')}
          </Button>
          <Button variant="destructive" onClick={onRemove}>
            {t('session.remove.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
