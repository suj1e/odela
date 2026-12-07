import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { BtwPane } from './BtwPane'

export function BtwDialog({
  open,
  onOpenChange,
  sessionId
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[min(620px,85vh)] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>{t('session.btw.header')}</DialogTitle>
          <DialogDescription>{t('session.btw.dialogDescription')}</DialogDescription>
        </DialogHeader>
        {sessionId ? <BtwPane sessionId={sessionId} /> : null}
      </DialogContent>
    </Dialog>
  )
}
