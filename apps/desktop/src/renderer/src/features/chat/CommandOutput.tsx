import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CodeBlock, CodeBlockContent } from '@/components/ui/code-block'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'
import type { CommandOutputState } from './session-state'

function isBootstrapOutput(output: CommandOutputState): boolean {
  return /^\s*toolCommands\s*:/i.test(output.text.trimStart())
}

export function CommandOutputs({ outputs }: { outputs: CommandOutputState[] }): React.JSX.Element | null {
  const { t } = useTranslation()
  const visible = outputs.filter((output) => !isBootstrapOutput(output))
  if (visible.length === 0) return null
  return (
    <Trace className="mx-8 my-2">
      {visible.map((output) => (
        <TraceCollapsible key={output.id} defaultOpen={output.status === 'error'}>
          <TraceCollapsibleTrigger>
            <TraceLine status={output.status === 'error' ? 'error' : undefined}>
              <TraceIcon>
                {output.status === 'error' ? (
                  <CircleAlert />
                ) : output.status === 'completed' ? (
                  <CircleCheck />
                ) : (
                  <LoaderCircle className="animate-spin" />
                )}
              </TraceIcon>
              <TraceTitle>{t('chat.commandOutput.title')}</TraceTitle>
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
      ))}
    </Trace>
  )
}
