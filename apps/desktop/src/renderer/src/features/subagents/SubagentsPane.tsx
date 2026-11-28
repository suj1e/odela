import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, Loader2, LoaderCircle } from 'lucide-react'
import type { WorkspaceSubagent } from '@shared/protocol'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

export function SubagentsPane({ sessionId }: { sessionId: string }): React.JSX.Element {
  const [subagents, setSubagents] = useState<WorkspaceSubagent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    const off = window.odela.core.onEvent((event) => {
      if (event.sessionId !== sessionId || event.type !== 'subagent.updated') return
      setSubagents((current) => {
        const index = current.findIndex((agent) => agent.id === event.subagent.id)
        if (index === -1) return [...current, event.subagent]
        return current.map((agent, i) => (i === index ? event.subagent : agent))
      })
    })

    void window.odela.core
      .snapshot(sessionId)
      .then((snapshot) => {
        if (!cancelled) setSubagents(snapshot.subagents ?? [])
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : '无法读取子代理')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      off()
    }
  }, [sessionId])

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-4 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        读取子代理…
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto p-3">
      {error ? <p className="mb-2 text-xs text-destructive">{error}</p> : null}
      {subagents.length === 0 ? (
        <p className="text-xs text-muted-foreground">这个 session 还没有子代理。</p>
      ) : null}
      <Trace>
        {subagents.map((agent) => {
          const running = agent.status === 'running'
          const failed = agent.status === 'failed' || agent.status === 'aborted'
          const done = agent.status === 'completed'
          const verb = done ? 'Ran' : running ? 'Running' : failed ? 'Failed' : 'Queued'

          return (
            <TraceCollapsible key={agent.id} defaultOpen={running || done}>
              <TraceCollapsibleTrigger>
                <TraceLine status={running ? 'running' : failed ? 'error' : done ? undefined : 'pending'}>
                  <TraceIcon>
                    {done ? (
                      <CircleCheck />
                    ) : running ? (
                      <LoaderCircle className="animate-spin" />
                    ) : failed ? (
                      <CircleAlert />
                    ) : (
                      <Loader2 />
                    )}
                  </TraceIcon>
                  <TraceTitle>
                    {verb} {agent.agent} subagent
                  </TraceTitle>
                </TraceLine>
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent>
                {agent.task || agent.assignment || agent.description ? (
                  <p className="mb-1 text-xs">{agent.task || agent.assignment || agent.description}</p>
                ) : null}
                {agent.currentTool ? (
                  <p className="text-[11px] text-muted-foreground">
                    {agent.currentTool}
                    {agent.currentToolIntent ? ` · ${agent.currentToolIntent}` : ''}
                  </p>
                ) : null}
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {agent.tokens !== undefined ? `${agent.tokens} tokens` : ''}
                  {agent.contextWindow
                    ? ` · context ${Math.round(((agent.contextTokens ?? 0) / agent.contextWindow) * 100)}%`
                    : ''}
                  {` · ${new Date(agent.updatedAt).toLocaleTimeString()}`}
                </p>
              </TraceCollapsibleContent>
            </TraceCollapsible>
          )
        })}
      </Trace>
    </div>
  )
}
