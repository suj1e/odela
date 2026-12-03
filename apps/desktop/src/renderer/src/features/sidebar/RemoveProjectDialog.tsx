import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

export function RemoveProjectDialog({
  open,
  name,
  count,
  onOpenChange,
  onRemove
}: {
  open: boolean
  name: string
  count: number
  onOpenChange: (open: boolean) => void
  onRemove: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('shell.removeProject.title')}</DialogTitle>
          <DialogDescription>
            {t('shell.removeProject.description', { name, count })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('shell.removeProject.cancel')}
          </Button>
          <Button variant="destructive" onClick={onRemove}>
            {t('shell.removeProject.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
