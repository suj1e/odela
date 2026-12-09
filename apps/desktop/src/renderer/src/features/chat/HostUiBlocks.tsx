import type { HostUiState } from './useHostUi'

export function HostUiBlocks({
  state,
  placement
}: {
  state: HostUiState
  placement: 'aboveEditor' | 'belowEditor'
}): React.JSX.Element | null {
  const statuses = placement === 'aboveEditor' ? Object.entries(state.statuses) : []
  const widgets = Object.entries(state.widgets).filter(
    ([, widget]) => widget.placement === placement
  )
  if (statuses.length === 0 && widgets.length === 0) return null

  return (
    <div className="chat-rail shrink-0 space-y-1 pb-1">
      {statuses.length ? (
        <div className="flex flex-wrap gap-1">
          {statuses.map(([key, value]) => (
            <span
              key={key}
              title={key}
              className="rounded-full border border-border/60 bg-surface/60 px-2 py-0.5 text-[10px] leading-4 text-muted-foreground"
            >
              {value}
            </span>
          ))}
        </div>
      ) : null}
      {widgets.length ? (
        <div className="rounded-xl border border-border/60 bg-surface/45 px-3 py-2 font-mono text-[10px] leading-4 text-muted-foreground">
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
