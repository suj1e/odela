import { ArrowDownIcon, CircleAlertIcon } from 'lucide-react'
import { useEffect } from 'react'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Marker, MarkerContent, MarkerIcon } from '@/components/ui/marker'
import { Message, MessageContent } from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
} from '@/components/ui/message-scroller'
import { cn } from '@/lib/utils'
import type { Attachment, Bot, Message as ChatMessage } from '@shared/protocol'
import type { AnswerOutcome } from '@/state/app-store'
import { MessageAttachments } from '@/features/attachments/message-attachments'
import { QuestionCard } from './question-card'
import { buildTimeline } from './timeline'
import { TypingIndicator } from './typing-indicator'

interface MessageListProps {
  bot: Bot
  messages: ChatMessage[]
  online: boolean
  highlightMessageId: string | null
  onAnswer: (questionId: string, text: string, attachmentIds: string[]) => Promise<AnswerOutcome>
  onPickAttachments: (botId: string, maxCount: number) => Promise<Attachment[]>
  onDiscardAttachment: (botId: string, attachmentId: string) => Promise<void>
  onOpenAttachment: (input: { botId: string; attachmentId: string; name: string }) => Promise<void>
  onRevealAttachment: (input: { botId: string; attachmentId: string; name: string }) => Promise<void>
}

function ScrollToTarget({ messageId }: { messageId: string | null }) {
  const { scrollToMessage } = useMessageScroller()
  useEffect(() => {
    if (!messageId) return
    scrollToMessage(messageId, { align: 'center', behavior: 'smooth' })
  }, [messageId, scrollToMessage])
  return null
}

export function MessageList({
  bot,
  messages,
  online,
  highlightMessageId,
  onAnswer,
  onPickAttachments,
  onDiscardAttachment,
  onOpenAttachment,
  onRevealAttachment,
}: MessageListProps) {
  const items = buildTimeline(messages)
  const drafting = bot.status === 'working'
  const highlightVisible =
    highlightMessageId && messages.some((message) => message.id === highlightMessageId)
      ? highlightMessageId
      : null

  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="end">
      <MessageScroller className="min-h-0 flex-1">
        <ScrollToTarget messageId={highlightVisible} />
        <MessageScrollerViewport aria-label="消息滚动区">
          <MessageScrollerContent
            role="log"
            aria-label={`与 ${bot.name} 的对话`}
            aria-live="polite"
            aria-relevant="additions"
            className="mx-auto w-full max-w-3xl gap-3 px-6 py-4"
          >
            {items.map((item) =>
              item.type === 'divider' ? (
                <MessageScrollerItem key={item.key} messageId={item.key}>
                  <Marker variant="separator" className="my-1">
                    <MarkerContent className="text-xs">{item.label}</MarkerContent>
                  </Marker>
                </MessageScrollerItem>
              ) : item.message.role === 'system' ? (
                <MessageScrollerItem key={item.key} messageId={item.message.id}>
                  <Marker variant="border" className="py-1">
                    <MarkerIcon className="text-destructive">
                      <CircleAlertIcon aria-hidden="true" />
                    </MarkerIcon>
                    <MarkerContent className="text-destructive">{item.message.text}</MarkerContent>
                  </Marker>
                </MessageScrollerItem>
              ) : item.message.kind === 'question' ? (
                <MessageScrollerItem
                  key={item.key}
                  messageId={item.message.id}
                  className={cn(highlightVisible === item.message.id && 'search-hit-highlight')}
                >
                  <Message align="start">
                    <MessageContent>
                      <QuestionCard
                        botId={bot.id}
                        message={item.message}
                        botName={bot.name}
                        disabled={!online}
                        onAnswer={onAnswer}
                        onPickAttachments={onPickAttachments}
                        onDiscardAttachment={onDiscardAttachment}
                        onOpenAttachment={onOpenAttachment}
                        onRevealAttachment={onRevealAttachment}
                      />
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              ) : (
                <MessageScrollerItem
                  key={item.key}
                  messageId={item.message.id}
                  scrollAnchor={item.message.role === 'user'}
                  className={cn(highlightVisible === item.message.id && 'search-hit-highlight')}
                >
                  <Message align={item.message.role === 'user' ? 'end' : 'start'}>
                    <MessageContent>
                      <Bubble
                        variant={item.message.role === 'user' ? 'default' : 'secondary'}
                        className="message-bubble"
                      >
                        <BubbleContent className="flex flex-col gap-2 px-3.5 py-3 leading-relaxed break-words whitespace-pre-wrap">
                          {item.message.text ? (
                            <span className="break-words whitespace-pre-wrap">
                              {item.message.text}
                            </span>
                          ) : null}
                          {item.message.attachments && item.message.attachments.length > 0 ? (
                            <MessageAttachments
                              botId={bot.id}
                              attachments={item.message.attachments}
                              onOpen={onOpenAttachment}
                              onReveal={onRevealAttachment}
                            />
                          ) : null}
                        </BubbleContent>
                      </Bubble>
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              ),
            )}
            {drafting ? (
              <MessageScrollerItem key="__drafting__" messageId="__drafting__">
                <TypingIndicator />
              </MessageScrollerItem>
            ) : null}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton>
          <ArrowDownIcon aria-hidden="true" />
          <span className="sr-only">回到底部</span>
        </MessageScrollerButton>
      </MessageScroller>
    </MessageScrollerProvider>
  )
}
