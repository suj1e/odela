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
import { Progress } from '@/components/ui/progress'
import type { UpdaterState } from '@shared/updater'

export function UpdateDialog({
  open,
  onOpenChange,
  state,
  onConfirm,
  onRetry,
  onManualDownload
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  state: UpdaterState
  onConfirm: () => void
  onRetry: () => void
  onManualDownload: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const available = state.status === 'available'
  const downloading = state.status === 'downloading'
  const downloaded = state.status === 'downloaded'
  const failed = state.status === 'error'
  const version = state.availableVersion ?? ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="min-w-0">
          <DialogTitle>
            {downloaded
              ? t('updater.title.ready')
              : downloading
                ? t('updater.title.downloading')
                : failed
                  ? t('updater.title.error')
                  : t('updater.title.available')}
          </DialogTitle>
          <DialogDescription className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words select-text [overflow-wrap:anywhere]">
            {available
              ? state.manual
                ? t('updater.description.manualAvailable', { version })
                : t('updater.description.available', { version })
              : downloading
                ? t('updater.description.downloading', { version })
                : downloaded
                  ? t('updater.description.ready', { version })
                  : failed
                    ? (state.error ?? t('updater.description.errorFallback'))
                    : t('updater.description.checking')}
          </DialogDescription>
          {available && !state.manual ? (
            <p className="text-xs leading-5 text-muted-foreground">
              {t('updater.description.restartNote')}
            </p>
          ) : null}
        </DialogHeader>

        {downloading ? (
          <div className="flex flex-col gap-2">
            <Progress value={state.percent ?? 0} />
            <span className="text-right text-xs text-muted-foreground">
              {Math.round(state.percent ?? 0)}%
            </span>
          </div>
        ) : null}

        <DialogFooter className="flex-wrap">
          {available && state.manual ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('updater.action.later')}
              </Button>
              <Button onClick={onManualDownload}>{t('updater.action.downloadManual')}</Button>
            </>
          ) : null}
          {available && !state.manual ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('updater.action.later')}
              </Button>
              <Button onClick={onConfirm}>{t('updater.action.downloadAndInstall')}</Button>
            </>
          ) : null}
          {downloaded ? <Button onClick={onConfirm}>{t('updater.action.restartNow')}</Button> : null}
          {downloading ? (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('updater.action.background')}
            </Button>
          ) : null}
          {failed ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('updater.action.close')}
              </Button>
              <Button onClick={onRetry}>{t('updater.action.retry')}</Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
