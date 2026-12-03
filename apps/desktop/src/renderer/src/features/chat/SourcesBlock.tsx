import { ArrowUpRight, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceMessage } from '@shared/protocol'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

type Source = NonNullable<WorkspaceMessage['sources']>[number]

export function SourcesBlock({ sources }: { sources: Source[] }): React.JSX.Element | null {
  const { t } = useTranslation()
  const unique = [...new Map(sources.map((source) => [source.url, source])).values()].filter(
    (source) => /^https?:\/\//i.test(source.url)
  )
  if (unique.length === 0) return null

  return (
    <Trace className="my-2">
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <Globe />
            </TraceIcon>
            <TraceTitle>{t('chat.sources.used', { count: unique.length })}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {unique.map((source) => (
              <a
                key={source.url}
                href={source.url}
                target="_blank"
                rel="noreferrer"
              >
                <TraceLine>
                  <TraceTitle>{source.title ?? hostname(source.url)}</TraceTitle>
                  <TraceIcon>
                    <ArrowUpRight />
                  </TraceIcon>
                </TraceLine>
                <span className="sr-only">{t('chat.sources.openInNewTab')}</span>
              </a>
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
