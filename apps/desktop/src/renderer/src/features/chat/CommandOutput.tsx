import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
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

export function CommandOutputs({ outputs }: { outputs: CommandOutputState[] }): React.JSX.Element | null {
  if (outputs.length === 0) return null
  return (
    <Trace className="mx-8 my-2">
      {outputs.map((output) => (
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
              <TraceTitle>Command output</TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <CodeBlock size="sm">
              <CodeBlockContent wrap className="max-h-64">
                {output.error || output.text}
              </CodeBlockContent>
            </CodeBlock>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      ))}
    </Trace>
  )
}
