import { ArrowDownIcon, CircleAlertIcon } from 'lucide-react'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Marker, MarkerContent, MarkerIcon } from '@/components/ui/marker'
import { Message, MessageContent } from '@/components/ui/message'
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport } from '@/components/ui/message-scroller'
import type { Bot, Message as ChatMessage } from '@shared/protocol'
import type { AnswerOutcome } from '@/state/app-store'
import { QuestionCard } from './question-card'
import { buildTimeline } from './timeline'
import { TypingIndicator } from './typing-indicator'

interface MessageListProps {
  bot: Bot
  messages: ChatMessage[]
  online: boolean
  onAnswer: (questionId: string, text: string) => Promise<AnswerOutcome>
}

export function MessageList({ bot, messages, online, onAnswer }: MessageListProps) {
  const items = buildTimeline(messages)
  const drafting = bot.status === 'working'

  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="end">
      <MessageScroller className="min-h-0 flex-1">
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
                <MessageScrollerItem key={item.key} messageId={item.message.id}>
                  <Message align="start">
                    <MessageContent>
                      <QuestionCard
                        message={item.message}
                        botName={bot.name}
                        disabled={!online}
                        onAnswer={onAnswer}
                      />
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              ) : (
                <MessageScrollerItem
                  key={item.key}
                  messageId={item.message.id}
                  scrollAnchor={item.message.role === 'user'}
                >
                  <Message align={item.message.role === 'user' ? 'end' : 'start'}>
                    <MessageContent>
                      <Bubble
                        variant={item.message.role === 'user' ? 'default' : 'secondary'}
                        className="message-bubble"
                      >
                        <BubbleContent className="px-3.5 py-3 leading-relaxed whitespace-pre-wrap break-words">
                          {item.message.text}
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
