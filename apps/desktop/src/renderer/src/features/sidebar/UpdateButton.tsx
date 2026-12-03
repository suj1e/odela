import { ArrowUpCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UpdaterState } from '@shared/updater'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'

export function UpdateButton({
  state,
  onClick
}: {
  state: UpdaterState
  onClick: () => void
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const visible =
    state.status === 'available' || state.status === 'downloading' || state.status === 'downloaded'

  if (!visible) return null

  return (
    <Hint
      label={
        state.status === 'available'
          ? t('updater.tooltip.available', { version: state.availableVersion ?? '' }).trim()
          : state.status === 'downloading'
            ? t('updater.tooltip.downloading', { percent: Math.round(state.percent ?? 0) })
            : t('updater.tooltip.ready')
      }
    >
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t('updater.view')}
        className="shrink-0 text-primary hover:bg-transparent hover:text-primary"
        onClick={onClick}
      >
        <ArrowUpCircle className="size-5" />
      </Button>
    </Hint>
  )
}
