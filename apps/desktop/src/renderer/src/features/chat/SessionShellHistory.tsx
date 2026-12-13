import type { WorkspaceShellExecution } from '@shared/protocol'
import { shellRunFromExecution, type ShellRunState } from './ShellRunCard'
import { SessionShellRun } from './SessionShellRun'

export function SessionShellHistory({
  shells,
  activeId,
  activeRun,
  onStop,
  onOpenFile
}: {
  shells: WorkspaceShellExecution[]
  activeId?: string
  activeRun?: ShellRunState | null
  onStop: () => void
  onOpenFile?: (path: string) => void
}): React.JSX.Element {
  return (
    <>
      {shells
        .filter((shell) => shell.id !== activeId)
        .map((shell) => (
          <SessionShellRun
            key={shell.id}
            run={shellRunFromExecution(shell)}
            onStop={() => {}}
            onOpenFile={onOpenFile}
          />
        ))}
      <SessionShellRun run={activeRun ?? null} onStop={onStop} onOpenFile={onOpenFile} />
    </>
  )
}
