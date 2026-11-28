import { useEffect, useState } from 'react'
import { Bot, CircleAlert, CircleCheck, Loader2, LoaderCircle, MessageSquare, X } from 'lucide-react'
import { toast } from 'sonner'
import type { WorkspaceSubagent } from '@shared/protocol'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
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
  const [steerTarget, setSteerTarget] = useState<WorkspaceSubagent | null>(null)
  const [steerMessage, setSteerMessage] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const control = async (
    agent: WorkspaceSubagent,
    op: 'cancel' | 'steer',
    message?: string
  ): Promise<void> => {
    setBusy(agent.id)
    try {
      await window.odela.core.subagentControl(sessionId, agent.id, op, message)
      if (op === 'cancel') toast.success('已取消子代理')
      else {
        toast.success('已发送指令')
        setSteerTarget(null)
        setSteerMessage('')
      }
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : '子代理操作失败')
    } finally {
      setBusy(null)
    }
  }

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
        if (snapshot.capabilities?.subagents) {
          void window.odela.core
            .sessionQuery(sessionId, 'subagents')
            .then((result) => {
              if (!cancelled && Array.isArray(result.subagents)) {
                setSubagents(result.subagents as WorkspaceSubagent[])
              }
            })
            .catch(() => {
              // Snapshot/events remain authoritative for harnesses without
              // a subagent snapshot query.
            })
        }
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
      <div className="flex flex-col gap-2 p-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-56" />
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto p-3">
      {error ? (
        <Alert variant="destructive" className="mb-2">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {subagents.length === 0 ? (
        <Empty className="border-0 py-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bot />
            </EmptyMedia>
            <EmptyTitle className="text-sm">这个 session 还没有子代理</EmptyTitle>
          </EmptyHeader>
        </Empty>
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
                {running ? (
                  <div className="mt-2 flex gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={busy === agent.id}
                      onClick={() => setSteerTarget(agent)}
                    >
                      <MessageSquare data-icon="inline-start" />
                      指导
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={busy === agent.id}
                      onClick={() => void control(agent, 'cancel')}
                    >
                      <X data-icon="inline-start" />
                      取消
                    </Button>
                  </div>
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
      <Dialog open={steerTarget !== null} onOpenChange={(open) => !open && setSteerTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>指导子代理</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="subagent-steer">指令</FieldLabel>
              <Textarea
                id="subagent-steer"
                value={steerMessage}
                onChange={(event) => setSteerMessage(event.target.value)}
                placeholder="补充约束、调整方向或要求先汇报"
                rows={4}
                autoFocus
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSteerTarget(null)}>
              取消
            </Button>
            <Button
              disabled={!steerMessage.trim() || busy !== null}
              onClick={() => {
                if (steerTarget) void control(steerTarget, 'steer', steerMessage.trim())
              }}
            >
              发送
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
