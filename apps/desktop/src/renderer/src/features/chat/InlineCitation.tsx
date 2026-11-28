import type { WorkspaceMessage } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger
} from '@/components/ui/hover-card'

type Source = NonNullable<WorkspaceMessage['sources']>[number]

export function InlineCitations({ sources }: { sources: Source[] }): React.JSX.Element | null {
  const unique = [...new Map(sources.map((source) => [source.url, source])).values()].filter(
    (source) => /^https?:\/\//i.test(source.url)
  )
  if (unique.length === 0) return null

  return (
    <span className="ml-1 inline-flex flex-wrap items-center gap-1 align-baseline">
      {unique.map((source) => (
        <InlineCitation key={source.url} source={source} />
      ))}
    </span>
  )
}

function InlineCitation({ source }: { source: Source }): React.JSX.Element {
  const host = hostname(source.url)
  const title = source.title ?? host

  return (
    <HoverCard openDelay={10} closeDelay={100}>
      <HoverCardTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          className="h-5 rounded-full px-1.5 text-[10px] font-normal"
          aria-label={`查看来源 ${title}`}
        >
          {host}
        </Button>
      </HoverCardTrigger>
      <HoverCardContent align="start" className="flex w-64 flex-col gap-1">
        <div className="font-medium">{title}</div>
        <p className="text-xs text-muted-foreground">
          {source.snippet ?? `来自 ${host} 的来源`}
        </p>
        <a
          href={source.url}
          target="_blank"
          rel="noreferrer"
          className="truncate text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          {host}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </HoverCardContent>
    </HoverCard>
  )
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
