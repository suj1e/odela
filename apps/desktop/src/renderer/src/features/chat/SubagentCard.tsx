import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Loader2 } from 'lucide-react'
import type { WorkspaceMessage, WorkspaceSubagent } from '@shared/protocol'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { TaskCard, type TaskStatus, type TaskStep } from './TaskCard'
import { useStepCollapse } from './useStepCollapse'

export function SubagentCard({
  sessionId,
  subagent
}: {
  sessionId: string
  subagent: WorkspaceSubagent
}): React.JSX.Element {
  const { t } = useTranslation()
  const running = subagent.status === 'running'
  const done = subagent.status === 'completed'
  const failed = subagent.status === 'failed' || subagent.status === 'aborted'
  const collapse = useStepCollapse(running ? 'running' : failed ? 'error' : undefined)
  const open = collapse.open
  const [transcript, setTranscript] = useState<WorkspaceMessage[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || transcript !== null || !subagent.sessionFile) return
    let active = true
    setLoading(true)
    setError(null)
    void window.odela.core
      .subagentMessages(sessionId, subagent.id, subagent.sessionFile)
      .then((result) => {
        if (active) setTranscript(result.messages)
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : t('chat.subagent.readError'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, transcript, sessionId, subagent.id, subagent.sessionFile])

  const titleKey = done
    ? 'chat.subagent.titleRan'
    : running
      ? 'chat.subagent.titleRunning'
      : failed
        ? 'chat.subagent.titleFailed'
        : 'chat.subagent.titleQueued'
  const status: TaskStatus = done ? 'done' : running ? 'running' : failed ? 'error' : 'pending'
  const steps = subagentSteps(transcript, subagent, status, t)
  const description = subagent.task || subagent.assignment || subagent.description
  const metrics = [
    subagent.tokens !== undefined ? t('chat.subagent.tokens', { tokens: subagent.tokens }) : null,
    subagent.contextWindow
      ? t('chat.subagent.context', {
          percent: Math.round(
            ((subagent.contextTokens ?? 0) / subagent.contextWindow) * 100
          )
        })
      : null
  ].filter((item): item is string => Boolean(item))

  return (
    <TaskCard
      title={t(titleKey, { agent: subagent.agent })}
      status={status}
      steps={steps}
      open={open}
      onOpenChange={collapse.onOpenChange}
      interactionProps={collapse.interactionProps}
    >
      {description ? <p className="text-xs">{description}</p> : null}
      {subagent.currentTool ? (
        <p className="text-[11px] text-muted-foreground">
          {subagent.currentTool}
          {subagent.currentToolIntent ? ` · ${subagent.currentToolIntent}` : ''}
        </p>
      ) : null}
      {metrics.length > 0 ? (
        <p className="text-[10px] text-muted-foreground">{metrics.join(' · ')}</p>
      ) : null}
      {subagent.sessionFile ? (
        loading ? (
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Loader2 className="size-3 animate-spin" />
            {t('chat.subagent.reading')}
          </p>
        ) : error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : (
          transcriptText(transcript, t)
        )
      ) : (
        <p className="text-[11px] text-muted-foreground">{t('chat.subagent.noRecord')}</p>
      )}
    </TaskCard>
  )
}

function subagentSteps(
  transcript: WorkspaceMessage[] | null,
  subagent: WorkspaceSubagent,
  status: TaskStatus,
  t: TFunction
): TaskStep[] {
  const steps: TaskStep[] = []
  for (const message of transcript ?? []) {
    for (const part of message.parts) {
      if (part.type !== 'tool') continue
      const label = part.toolName ?? t('chat.subagent.toolFallback')
      const args = formatToolArgs(part.toolArgs)
      steps.push({
        title: args ? `${label} ${args}` : label,
        status: status === 'error' ? 'error' : 'done'
      })
    }
  }
  if (status === 'running' && steps.length > 0) {
    steps[steps.length - 1] = { ...steps[steps.length - 1], status: 'running' }
  }
  if (steps.length === 0 && subagent.currentTool) {
    steps.push({
      title: `${subagent.currentTool}${subagent.currentToolIntent ? ` · ${subagent.currentToolIntent}` : ''}`,
      status: status === 'error' ? 'error' : status === 'running' ? 'running' : 'done'
    })
  }
  return steps
}

function transcriptText(
  transcript: WorkspaceMessage[] | null,
  t: TFunction
): React.JSX.Element | null {
  const text = (transcript ?? [])
    .flatMap((message) => message.parts)
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('\n\n')
    .trim()
  if (!text) {
    return <p className="text-[11px] text-muted-foreground">{t('chat.subagent.noText')}</p>
  }
  return <p className="whitespace-pre-wrap text-xs text-muted-foreground">{text}</p>
}

function formatToolArgs(raw?: string): string {
  if (!raw) return ''
  try {
    const value: unknown = JSON.parse(raw)
    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>
      if (typeof record.command === 'string') return record.command
      if (typeof record.path === 'string') return record.path
    }
  } catch {
    return raw
  }
  return raw
}
