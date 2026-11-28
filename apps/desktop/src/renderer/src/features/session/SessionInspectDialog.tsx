import { useEffect, useState } from 'react'
import {
  Copy,
  Download,
  FileJson,
  GitBranch,
  Loader2,
  MessageSquare,
  Share2,
  Square,
  TerminalSquare
} from 'lucide-react'
import { toast } from 'sonner'
import type { SessionSummary } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field, FieldLabel } from '@/components/ui/field'
import { CodeBlock, CodeBlockContent } from '@/components/ui/code-block'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

type Stats = Record<string, unknown>

function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function percentValue(stats: Stats): number | null {
  const usage = stats.contextUsage
  if (!usage || typeof usage !== 'object') return null
  return numberValue((usage as Record<string, unknown>).percent)
}

export function SessionInspectDialog({
  session,
  open,
  onOpenChange,
  shellEnabled
}: {
  session: SessionSummary | null
  open: boolean
  onOpenChange: (open: boolean) => void
  shellEnabled: boolean
}): React.JSX.Element {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [handoff, setHandoff] = useState('')
  const [handoffText, setHandoffText] = useState('')
  const [sessionPath, setSessionPath] = useState('')
  const [shellCommand, setShellCommand] = useState('')
  const [shellOutput, setShellOutput] = useState('')

  useEffect(() => {
    if (!open || !session) return
    let cancelled = false
    setLoading(true)
    setStats(null)
    void window.odela.core
      .sessionQuery(session.id, 'stats')
      .then((result) => {
        if (!cancelled) setStats(result)
      })
      .catch((error: unknown) => {
        if (!cancelled) toast.error(error instanceof Error ? error.message : '读取统计失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, session])

  const run = async (op: 'export' | 'handoff' | 'switch'): Promise<void> => {
    if (!session) return
    setBusy(op)
    try {
      const result =
        op === 'export'
          ? await window.odela.core.sessionQuery(session.id, 'export')
          : op === 'handoff'
            ? await window.odela.core.sessionQuery(session.id, 'handoff', {
                customInstructions: handoff || undefined
              })
            : await window.odela.core.sessionQuery(session.id, 'switch', { sessionPath })
      if (op === 'handoff') {
        setHandoffText(
          String(result.text ?? result.content ?? result.markdown ?? result.savedPath ?? result.path ?? JSON.stringify(result, null, 2))
        )
        toast.success('已生成交接摘要')
      } else if (op === 'export') {
        const path = String(
          result.path ?? result.outputPath ?? result.file ?? result.htmlPath ?? result.savedPath ?? ''
        )
        toast.success(path ? `已导出到 ${path}` : '已生成 HTML')
      } else if (result.cancelled === true) {
        toast.error('切换被 harness 拒绝')
      } else {
        toast.success('会话已切换')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '会话操作失败')
    } finally {
      setBusy(null)
    }
  }

  const runShell = async (op: 'run' | 'abort'): Promise<void> => {
    if (!session) return
    setBusy('shell')
    try {
      const result = await window.odela.core.sessionShell(session.id, op, shellCommand || undefined)
      if (op === 'abort') {
        toast.success('已停止 shell')
        return
      }
      setShellOutput(
        [String(result.output ?? ''), result.exitCode !== undefined ? `exit ${result.exitCode}` : '']
          .filter(Boolean)
          .join('\n')
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'shell 执行失败')
    } finally {
      setBusy(null)
    }
  }

  const percent = stats ? percentValue(stats) : null
  const usage = stats?.contextUsage
  const usageRecord = usage && typeof usage === 'object' ? (usage as Record<string, unknown>) : null
  const metrics = stats
    ? [
        ['消息', numberValue(stats.messageCount)],
        ['工具调用', numberValue(stats.toolCallCount)],
        ['Token', numberValue(usageRecord?.tokens)],
        ['上下文窗口', numberValue(usageRecord?.contextWindow)],
        ['模型', typeof stats.model === 'string' ? stats.model : null],
        ['Harness', typeof stats.harness === 'string' ? stats.harness : null]
      ].filter((entry): entry is [string, string | number] => entry[1] !== null && entry[1] !== undefined)
    : []
  const hasStats = stats !== null && Object.keys(stats).length > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[86vh] overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="size-4" />
            会话信息
          </DialogTitle>
          <DialogDescription>
            {session ? `${session.title || session.cwd} · ${session.harnessId}` : '未选择会话'}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-14 text-sm text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin" />
            读取中…
          </div>
        ) : (
          <Tabs defaultValue="overview" className="min-h-0">
            <TabsList>
              <TabsTrigger value="overview">概览</TabsTrigger>
              <TabsTrigger value="export">导出</TabsTrigger>
              <TabsTrigger value="handoff">交接</TabsTrigger>
              <TabsTrigger value="switch">切换</TabsTrigger>
              {shellEnabled ? <TabsTrigger value="shell">Shell</TabsTrigger> : null}
            </TabsList>

            <TabsContent value="overview" className="flex min-h-0 flex-col gap-3">
              {percent !== null ? (
                <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span>上下文使用</span>
                    <span className="tabular-nums">{Math.round(percent)}%</span>
                  </div>
                  <Progress value={percent} />
                </div>
              ) : null}
              {metrics.length ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {metrics.map(([label, value]) => (
                    <div key={label} className="rounded-lg border bg-muted/20 px-3 py-2">
                      <p className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</p>
                      <p className="mt-0.5 truncate text-sm font-medium tabular-nums">{value}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              <CodeBlock>
                <CodeBlockContent wrap className="max-h-[240px]">
                  {hasStats ? JSON.stringify(stats, null, 2) : '没有可显示的统计'}
                </CodeBlockContent>
              </CodeBlock>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    void window.odela.core
                      .sessionQuery(session?.id ?? '', 'last-assistant-text')
                      .then((result) => {
                        const text = String(result.text ?? result.content ?? '')
                        if (!text) throw new Error('没有最后一条回复')
                        return navigator.clipboard.writeText(text)
                      })
                      .then(() => toast.success('已复制最后回复'))
                      .catch((error: unknown) =>
                        toast.error(error instanceof Error ? error.message : '复制失败')
                      )
                  }}
                >
                  <MessageSquare data-icon="inline-start" />
                  最后回复
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard.writeText(JSON.stringify(stats ?? {}, null, 2))
                    toast.success('已复制统计')
                  }}
                >
                  <Copy data-icon="inline-start" />
                  复制 JSON
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="export" className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                使用 harness 原生 HTML 导出。核心返回实际写入路径。
              </p>
              <Button disabled={busy !== null} onClick={() => void run('export')}>
                {busy === 'export' ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : (
                  <Download data-icon="inline-start" />
                )}
                导出 HTML
              </Button>
            </TabsContent>

            <TabsContent value="handoff" className="flex flex-col gap-3">
              <Field>
                <FieldLabel htmlFor="handoff-instructions">交接重点（可选）</FieldLabel>
                <Textarea
                  id="handoff-instructions"
                  value={handoff}
                  onChange={(event) => setHandoff(event.target.value)}
                  placeholder="例如：只保留未完成的迁移和风险"
                  rows={5}
                />
              </Field>
              <Button disabled={busy !== null} onClick={() => void run('handoff')}>
                {busy === 'handoff' ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : (
                  <Share2 data-icon="inline-start" />
                )}
                生成交接摘要
              </Button>
              {handoffText ? (
                <>
                  <Separator />
                  <CodeBlock>
                    <CodeBlockContent wrap className="max-h-[260px]">
                      {handoffText}
                    </CodeBlockContent>
                  </CodeBlock>
                </>
              ) : null}
            </TabsContent>

            <TabsContent value="switch" className="flex flex-col gap-3">
              <Field>
                <FieldLabel htmlFor="switch-session-path">Native session 文件</FieldLabel>
                <Input
                  id="switch-session-path"
                  value={sessionPath}
                  onChange={(event) => setSessionPath(event.target.value)}
                  placeholder="/path/to/session.jsonl"
                />
              </Field>
              <Button
                disabled={busy !== null || !sessionPath.trim()}
                onClick={() => void run('switch')}
              >
                {busy === 'switch' ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : (
                  <GitBranch data-icon="inline-start" />
                )}
                切换到该会话
              </Button>
            </TabsContent>
            {shellEnabled ? (
              <TabsContent value="shell" className="flex flex-col gap-3">
                <Field>
                  <FieldLabel htmlFor="shell-command">在 harness 上下文中运行</FieldLabel>
                  <Textarea
                    id="shell-command"
                    value={shellCommand}
                    onChange={(event) => setShellCommand(event.target.value)}
                    placeholder="pwd && git status --short"
                    className="font-mono text-xs"
                    rows={4}
                  />
                </Field>
                <div className="flex gap-2">
                  <Button
                    disabled={busy !== null || !shellCommand.trim()}
                    onClick={() => void runShell('run')}
                  >
                    {busy === 'shell' ? (
                      <Loader2 data-icon="inline-start" className="animate-spin" />
                    ) : (
                      <TerminalSquare data-icon="inline-start" />
                    )}
                    运行
                  </Button>
                  <Button variant="outline" disabled={busy !== null} onClick={() => void runShell('abort')}>
                    <Square data-icon="inline-start" />
                    停止
                  </Button>
                </div>
                {shellOutput ? (
                  <CodeBlock>
                    <CodeBlockContent wrap className="max-h-[260px]">
                      {shellOutput}
                    </CodeBlockContent>
                  </CodeBlock>
                ) : null}
              </TabsContent>
            ) : null}
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  )
}
