import { useTranslation } from 'react-i18next'
import {
  CircleAlert,
  CircleCheck,
  LoaderCircle
} from 'lucide-react'
import type { WorkspaceTool } from '@shared/protocol'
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
import { ToolDetails, ToolGlyph, toolHasDetails, toolStatus, toolTitle } from './ToolDetails'

export function ChainOfThought({
  tools
}: {
  tools: WorkspaceTool[]
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const active = tools.some((tool) => toolStatus(tool) === 'running')
  const failed = tools.filter((tool) => toolStatus(tool) === 'error').length
  const status = active ? 'running' : failed > 0 ? 'error' : undefined
  const collapse = useStepCollapse(status)

  if (tools.length === 0) return null
  const title = active
    ? t('chat.research.running')
    : `${t('chat.research.steps', { count: tools.length })}${
        failed > 0 ? t('chat.research.failedSuffix', { count: failed }) : ''
      }`

  return (
    <Trace className="my-2">
      <TraceCollapsible
        open={collapse.open}
        onOpenChange={collapse.onOpenChange}
        {...collapse.interactionProps}
      >
        <TraceCollapsibleTrigger>
          <TraceLine status={status}>
            <TraceIcon>
              <StatusIcon status={status} />
            </TraceIcon>
            <TraceTitle>{title}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {tools.map((tool) => (
              <Step key={tool.id} tool={tool} />
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

export function ToolSteps({ tools }: { tools: WorkspaceTool[] }): React.JSX.Element | null {
  if (tools.length === 0) return null
  return (
    <>
      {tools.map((tool) => (
        <Trace key={tool.id} className="my-1">
          <Step tool={tool} />
        </Trace>
      ))}
    </>
  )
}

function Step({ tool }: { tool: WorkspaceTool }): React.JSX.Element {
  const { t } = useTranslation()
  const status = toolStatus(tool)
  const collapse = useStepCollapse(status)
  const errorSummary = tool.error?.message?.split('\n')[0]

  const line = (
    <TraceLine status={status}>
      <TraceIcon>
        <ToolGlyph tool={tool} />
      </TraceIcon>
      <TraceTitle>{toolTitle(tool, t)}</TraceTitle>
      {status === 'error' && errorSummary ? (
        <TraceDescription className="max-w-48 truncate">{errorSummary}</TraceDescription>
      ) : null}
    </TraceLine>
  )

  if (!toolHasDetails(tool)) return line

  return (
    <TraceCollapsible
      open={collapse.open}
      onOpenChange={collapse.onOpenChange}
      {...collapse.interactionProps}
    >
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <ToolDetails tool={tool} />
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

function StatusIcon({
  status
}: {
  status?: 'running' | 'error'
}): React.JSX.Element {
  if (status === 'running') return <LoaderCircle className="animate-spin" />
  return status === 'error' ? <CircleAlert /> : <CircleCheck />
}
