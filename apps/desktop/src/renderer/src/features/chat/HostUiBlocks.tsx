import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { HostUiState } from './useHostUi'

export function HostUiBlocks({
  state,
  placement
}: {
  state: HostUiState
  placement: 'aboveEditor' | 'belowEditor'
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const statuses = placement === 'aboveEditor' ? Object.entries(state.statuses) : []
  const widgets = Object.entries(state.widgets).filter(
    ([, widget]) => widget.placement === placement
  )
  if (statuses.length === 0 && widgets.length === 0) return null

  const primaryText = statuses[0]?.[1]
  const extra = Math.max(0, statuses.length - 1)

  return (
    <div className="chat-rail flex shrink-0 flex-col gap-1 pb-1">
      {statuses.length ? (
        <div className="flex">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-5 max-w-full gap-1.5 rounded-full border border-border/60 surface-control px-2.5 text-[11px] font-normal text-muted-foreground hover:bg-state-hover hover:text-foreground focus-visible:ring-0 aria-expanded:bg-state-hover aria-expanded:text-foreground"
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-chart-1"
                />
                <span className="min-w-0 truncate">{primaryText}</span>
                {extra > 0 ? (
                  <span className="shrink-0 text-muted-foreground/70">+{extra}</span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent side="top" align="start" sideOffset={6} className="w-72 p-0">
              <div className="border-b border-border/60 px-3 py-2 text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
                {t('chat.hostUi.statuses.title')}
              </div>
              <div className="flex max-h-64 flex-col gap-2 overflow-y-auto p-3">
                {statuses.map(([key, value]) => (
                  <div key={key} title={key} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 size-1.5 shrink-0 rounded-full bg-chart-1"
                    />
                    <span className="sr-only">{key}: </span>
                    <p className="min-w-0 text-xs leading-4 break-words text-foreground">{value}</p>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      ) : null}
      {widgets.length ? (
        <div className="max-h-32 overflow-y-auto rounded-lg border border-border/60 surface-control px-2.5 py-2 font-mono text-[9.5px] leading-4 text-muted-foreground">
          {widgets.flatMap(([key, widget]) =>
            widget.lines.map((line, index) => (
              <div key={`${key}-${index}`} className="whitespace-pre-wrap">
                {line}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}
