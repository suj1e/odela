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
    <div className="shrink-0 px-5 pb-1">
      {statuses.length ? (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
          {statuses.map(([key, value]) => (
            <span key={key} title={key}>
              {value}
            </span>
          ))}
        </div>
      ) : null}
      {widgets.length ? (
        <div className="font-mono text-[10px] leading-4 text-muted-foreground">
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
