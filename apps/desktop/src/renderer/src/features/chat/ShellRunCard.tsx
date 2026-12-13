import { useTranslation } from 'react-i18next'
import type { WorkspaceShellExecution } from '@shared/protocol'
import { CircleAlert, CircleCheck, LoaderCircle, Square } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CodeBlock, CodeBlockContent } from '@/components/ui/code-block'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

export interface ShellRunState {
  id: string
  command: string
  exclude: boolean
  output: string
  status: 'running' | 'completed' | 'cancelled' | 'error'
  exitCode?: number
  truncated?: boolean
  fullOutputPath?: string
  error?: string
}

export function shellRunFromExecution(shell: WorkspaceShellExecution): ShellRunState {
  return {
    id: shell.id,
    command: shell.command,
    exclude: shell.excludeFromContext,
    output: shell.output,
    status: shell.cancelled
      ? 'cancelled'
      : shell.exitCode !== undefined && shell.exitCode !== 0
        ? 'error'
        : 'completed',
    exitCode: shell.exitCode,
    truncated: shell.truncated,
    fullOutputPath: shell.fullOutputPath
  }
}

export function ShellRunCard({
  run,
  onStop,
  onOpenFile
}: {
  run: ShellRunState
  onStop: () => void
  onOpenFile?: (path: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const status = run.status === 'running' ? 'running' : run.status === 'error' ? 'error' : undefined
  const output = run.error ?? run.output

  return (
    <Trace className="mx-8 my-2">
      <TraceCollapsible
        defaultOpen
      >
        <TraceCollapsibleTrigger>
          <TraceLine status={status}>
            <TraceIcon>
              {status === 'error' ? (
                <CircleAlert />
              ) : status === 'running' ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <CircleCheck />
              )}
            </TraceIcon>
            <TraceTitle>
              <span className="font-mono">
                {run.exclude ? '!!' : '!'} {run.command}
              </span>
            </TraceTitle>
            <Badge variant="outline" className="h-4 px-1.5 text-[9px]">
              {run.exclude ? t('chat.shell.excluded') : t('chat.shell.inContext')}
            </Badge>
            {run.exitCode !== undefined ? (
              <TraceDescription className="font-mono">
                {t('chat.shell.exit', { code: run.exitCode })}
              </TraceDescription>
            ) : null}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          {status === 'running' ? (
            <Button type="button" variant="outline" size="xs" onClick={onStop}>
              <Square data-icon="inline-start" />
              {t('chat.shell.stop')}
            </Button>
          ) : null}
          {output ? (
            <CodeBlock size="sm">
              <CodeBlockContent wrap className="max-h-64" aria-live="polite">
                {output}
              </CodeBlockContent>
            </CodeBlock>
          ) : (
            <p className="text-xs text-muted-foreground">
              {run.status === 'running' ? t('chat.shell.running') : t('chat.shell.empty')}
            </p>
          )}
          {run.truncated ? (
            <Badge variant="outline" className="mt-1">
              {t('chat.shell.truncated')}
            </Badge>
          ) : null}
          {run.fullOutputPath && onOpenFile ? (
            <Button
              variant="link"
              size="sm"
              className="mt-1 h-7 px-0 text-xs"
              onClick={() => onOpenFile(run.fullOutputPath ?? '')}
            >
              {t('chat.shell.openFullOutput')}
            </Button>
          ) : null}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
