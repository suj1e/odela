import { LoaderCircleIcon } from 'lucide-react'
import { Message, MessageContent } from '@/components/ui/message'

/** Drafting 指示：仅由 bot.status === 'working' 驱动（OSC 7501）。 */
export function TypingIndicator() {
  return (
    <Message align="start">
      <MessageContent>
        <div
          role="status"
          aria-live="polite"
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-transparent px-3 py-2 text-sm text-muted-foreground"
        >
          <LoaderCircleIcon className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
          <span className="shimmer">Drafting</span>
        </div>
      </MessageContent>
    </Message>
  )
}
