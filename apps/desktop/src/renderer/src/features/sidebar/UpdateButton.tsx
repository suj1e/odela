import { ArrowUpCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UpdaterState } from '@shared/updater'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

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
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('updater.view')}
          className="shrink-0 text-primary hover:bg-transparent hover:text-primary"
          onClick={onClick}
        >
          <ArrowUpCircle className="size-5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {state.status === 'available'
          ? t('updater.tooltip.available', { version: state.availableVersion ?? '' }).trim()
          : state.status === 'downloading'
            ? t('updater.tooltip.downloading', { percent: Math.round(state.percent ?? 0) })
            : t('updater.tooltip.ready')}
      </TooltipContent>
    </Tooltip>
  )
}
