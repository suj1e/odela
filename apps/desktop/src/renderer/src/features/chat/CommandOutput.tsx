import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
import { useStepCollapse } from './useStepCollapse'
import type { CommandOutputState } from './session-state'

function isBootstrapOutput(output: CommandOutputState): boolean {
  return /^\s*toolCommands\s*:/i.test(output.text.trimStart())
}

export function CommandOutputs({ outputs }: { outputs: CommandOutputState[] }): React.JSX.Element | null {
  const visible = outputs.filter((output) => !isBootstrapOutput(output))
  if (visible.length === 0) return null
  return (
    <Trace className="mx-8 my-2">
      {visible.map((output) => (
        <CommandOutputItem key={output.id} output={output} />
      ))}
    </Trace>
  )
}

function CommandOutputItem({ output }: { output: CommandOutputState }): React.JSX.Element {
  const { t } = useTranslation()
  const status =
    output.status === 'error' ? 'error' : output.status === undefined ? 'running' : undefined
  const collapse = useStepCollapse(status)
  const errorSummary = output.error?.split('\n')[0]

  return (
    <TraceCollapsible
      open={collapse.open}
      onOpenChange={collapse.onOpenChange}
      {...collapse.interactionProps}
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
          <TraceTitle>{t('chat.commandOutput.title')}</TraceTitle>
          {status === 'error' && errorSummary ? (
            <TraceDescription className="max-w-48 truncate">{errorSummary}</TraceDescription>
          ) : null}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockContent
            wrap
            aria-label={t('chat.commandOutput.title')}
            className="max-h-48 overflow-y-auto overscroll-contain"
          >
            {output.error || output.text}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}
