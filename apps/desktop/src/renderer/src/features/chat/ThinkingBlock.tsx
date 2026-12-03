import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Brain, Lightbulb } from 'lucide-react'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

export function ThinkingBlock({
  text,
  running = false,
  streaming = false,
  duration
}: {
  text: string
  running?: boolean
  streaming?: boolean
  duration?: number
}): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState<boolean>()
  const title = running
    ? t('chat.thinking.running')
    : duration !== undefined
      ? t('chat.thinking.thoughtFor', { duration })
      : t('chat.thinking.thought')

  const line = (
    <TraceLine status={running ? 'running' : undefined}>
      <TraceIcon>
        {running ? <Brain /> : <Lightbulb />}
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
    </TraceLine>
  )

  if (text.length === 0) return <Trace className="my-1">{line}</Trace>

  return (
    <Trace className="my-1">
      <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="text-xs whitespace-pre-wrap">
          {text}
          {streaming ? <span className="session-stream-caret" aria-hidden /> : null}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
