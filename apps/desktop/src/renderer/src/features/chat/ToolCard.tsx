import { Wrench } from 'lucide-react'
import type { WorkspaceTool } from '@shared/protocol'
import { Badge } from '@/components/ui/badge'

export function ToolCard({ tool }: { tool: WorkspaceTool }): React.JSX.Element {
  const diff = toolDiff(tool)
  const media = toolMedia(tool)

  return (
    <div className="my-1 w-full max-w-2xl rounded-lg border border-border bg-card/60 p-2.5 text-xs">
      <div className="flex items-center gap-2">
        <Wrench className="size-3.5 text-muted-foreground" />
        <span className="font-medium">{tool.name}</span>
        <Badge variant={tool.status === 'failed' ? 'destructive' : 'secondary'} className="ml-auto">
          {tool.status}
        </Badge>
      </div>
      {tool.intent ? <p className="mt-1 text-muted-foreground">{tool.intent}</p> : null}
      {tool.input ? (
        <pre className="mt-2 max-h-32 overflow-auto rounded bg-muted/40 p-2 text-[11px] text-muted-foreground">
          {preview(tool.input)}
        </pre>
      ) : null}
      {diff ? (
        <pre className="mt-2 max-h-48 overflow-auto rounded bg-muted/40 p-2 text-[11px] text-muted-foreground">
          {diff}
        </pre>
      ) : null}
      {media ? (
        <img
          src={media}
          alt=""
          className="mt-2 max-h-64 rounded border border-border object-contain"
          referrerPolicy="no-referrer"
        />
      ) : null}
    </div>
  )
}

function toolDiff(tool: WorkspaceTool): string | null {
  const result = tool.result
  if (!result || typeof result !== 'object') return null
  for (const key of ['diff', 'patch', 'unifiedDiff']) {
    const value = result[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  return null
}

function toolMedia(tool: WorkspaceTool): string | null {
  const result = tool.result
  if (!result || typeof result !== 'object') return null
  const url = result.url
  if (typeof url === 'string' && /^https?:\/\//.test(url)) return url
  return null
}

function preview(value: unknown): string {
  const text = JSON.stringify(value, null, 2)
  return text.length > 1200 ? `${text.slice(0, 1200)}\n…` : text
}
