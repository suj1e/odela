import { TerminalTab } from './TerminalTab'

export function TerminalPane({
  root,
  active
}: {
  root: string
  active: boolean
}): React.JSX.Element {
  return (
    <div className="h-full min-h-0 surface-sunken">
      <TerminalTab root={root} active={active} />
    </div>
  )
}
