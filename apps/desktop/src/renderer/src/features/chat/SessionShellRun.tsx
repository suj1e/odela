import { MessageScrollerItem } from '@/components/ui/message-scroller'
import { ShellRunCard, type ShellRunState } from './ShellRunCard'

export function SessionShellRun({
  run,
  onStop,
  onOpenFile
}: {
  run: ShellRunState | null
  onStop: () => void
  onOpenFile?: (path: string) => void
}): React.JSX.Element | null {
  if (!run) return null
  return (
    <MessageScrollerItem messageId={`shell-${run.id}`}>
      <ShellRunCard run={run} onStop={onStop} onOpenFile={onOpenFile} />
    </MessageScrollerItem>
  )
}
