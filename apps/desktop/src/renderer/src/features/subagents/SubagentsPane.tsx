import { useEffect, useState } from 'react'
import { Bot, Loader2 } from 'lucide-react'
import type { WorkspaceSubagent } from '@shared/protocol'
import { Badge } from '@/components/ui/badge'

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
      <div className="grid gap-2">
        {subagents.map((agent) => (
          <div key={agent.id} className="rounded-lg border border-border bg-card/50 p-3">
            <div className="flex items-center gap-2">
              <Bot className="size-3.5 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-xs font-medium">
                {agent.agent}
              </span>
              <Badge variant={agent.status === 'failed' ? 'destructive' : 'secondary'}>
                {agent.status}
              </Badge>
            </div>
            {agent.task || agent.assignment || agent.description ? (
              <p className="mt-1.5 line-clamp-3 text-xs text-muted-foreground">
                {agent.task || agent.assignment || agent.description}
              </p>
            ) : null}
            {agent.currentTool ? (
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                {agent.currentTool}
                {agent.currentToolIntent ? ` · ${agent.currentToolIntent}` : ''}
              </p>
            ) : null}
            <div className="mt-1.5 flex flex-wrap gap-2 text-[10px] text-muted-foreground">
              {agent.tokens !== undefined ? <span>{agent.tokens} tokens</span> : null}
              {agent.contextWindow ? (
                <span>
                  context {Math.round(((agent.contextTokens ?? 0) / agent.contextWindow) * 100)}%
                </span>
              ) : null}
              <span>{new Date(agent.updatedAt).toLocaleTimeString()}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
