import { useRef } from 'react'
import {
  MessageScrollerContent,
  MessageScrollerViewport
} from '@/components/ui/message-scroller'
import { ChatScrollbar } from './ChatScrollbar'

export function ChatViewport({
  ariaBusy,
  children
}: {
  ariaBusy: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const viewportRef = useRef<HTMLDivElement>(null)

  return (
    <>
      <MessageScrollerViewport ref={viewportRef} className="chat-scroll-viewport select-text">
        <MessageScrollerContent aria-busy={ariaBusy} className="chat-rail gap-4 py-8">
          {children}
        </MessageScrollerContent>
      </MessageScrollerViewport>
      <ChatScrollbar viewportRef={viewportRef} />
    </>
  )
}
