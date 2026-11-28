import { useState } from 'react'
import { Brain } from 'lucide-react'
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

  const line = (
    <TraceLine status={running ? 'running' : undefined}>
      <TraceIcon>
        <Brain />
      </TraceIcon>
      <TraceTitle>{running ? 'Thinking' : 'Thought'}</TraceTitle>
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
