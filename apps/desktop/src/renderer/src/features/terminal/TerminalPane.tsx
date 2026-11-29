import { TerminalTab } from './TerminalTab'

export function TerminalPane({
  root,
  active
}: {
  root: string
  active: boolean
}): React.JSX.Element {
  return (
    <div className="h-full min-h-0 bg-background">
      <TerminalTab root={root} active={active} />
    </div>
  )
}
