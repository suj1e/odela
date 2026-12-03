import { useState } from 'react'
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
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'
import { ToolDetails, ToolGlyph, toolHasDetails, toolStatus, toolTitle } from './ToolDetails'

export function ChainOfThought({
  tools
}: {
  tools: WorkspaceTool[]
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const [open, setOpen] = useState<boolean>()
  if (tools.length === 0) return null

  const hasRunning = tools.some((tool) => toolStatus(tool) === 'running')
  const active = hasRunning
  const failed = tools.filter((tool) => toolStatus(tool) === 'error').length
  const status = active ? 'running' : failed > 0 ? 'error' : undefined
  const title = active
    ? t('chat.research.running')
    : `${t('chat.research.steps', { count: tools.length })}${
        failed > 0 ? t('chat.research.failedSuffix', { count: failed }) : ''
      }`

  return (
    <Trace className="my-2">
      <TraceCollapsible open={open ?? active} onOpenChange={setOpen}>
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
  const line = (
    <TraceLine status={status}>
      <TraceIcon>
        <ToolGlyph tool={tool} />
      </TraceIcon>
      <TraceTitle>{toolTitle(tool, t)}</TraceTitle>
    </TraceLine>
  )

  if (!toolHasDetails(tool)) return line

  return (
    <TraceCollapsible defaultOpen={status === 'error' || tool.status === 'running'}>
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
