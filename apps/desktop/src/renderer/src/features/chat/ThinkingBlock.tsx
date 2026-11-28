import { useEffect, useRef, useState } from 'react'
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
  running = false
}: {
  text: string
  running?: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState<boolean>()
  const startedAt = useRef<number | null>(null)
  const [elapsed, setElapsed] = useState<number | null>(null)

  useEffect(() => {
    if (running) {
      startedAt.current ??= Date.now()
      return
    }
    if (startedAt.current === null) return
    setElapsed(Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)))
    startedAt.current = null
  }, [running])

  const title = running
    ? 'Thinking'
    : elapsed !== null
      ? `Thought for ${elapsed}s`
      : 'Thought'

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
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
