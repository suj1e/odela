import { useTranslation } from 'react-i18next'
import type { InstalledPlugin } from '@shared/plugins'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

export function PluginRemoveDialog({
  plugin,
  busy,
  onOpenChange,
  onRemove
}: {
  plugin: InstalledPlugin | null
  busy: boolean
  onOpenChange: (open: boolean) => void
  onRemove: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open={plugin !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('shell.plugins.removeTitle')}</DialogTitle>
          <DialogDescription>
            {t('shell.plugins.removeDescription', { name: plugin?.manifest.name ?? '' })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('shell.plugins.cancel')}
          </Button>
          <Button variant="destructive" disabled={busy} onClick={onRemove}>
            {t('shell.plugins.remove')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
