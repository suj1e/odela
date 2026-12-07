import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { HistoryPane } from './HistoryPane'

export function HistoryDialog({
  open,
  onOpenChange,
  sessionId,
  onChanged
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId?: string
  onChanged: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[min(620px,85vh)] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>{t('session.history.header')}</DialogTitle>
          <DialogDescription>{t('session.history.dialogDescription')}</DialogDescription>
        </DialogHeader>
        {sessionId ? (
          <HistoryPane sessionId={sessionId} onChanged={onChanged} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
