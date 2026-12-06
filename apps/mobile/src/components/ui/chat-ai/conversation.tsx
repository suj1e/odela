import { memo, useEffect, useRef, type ReactNode } from 'react'
import {
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import {
  FlashList,
  type FlashListProps,
  type FlashListRef,
  type ListRenderItem,
} from '@shopify/flash-list'

import { Text } from '@/components/ui/text'
import { Message, MessageContent, MessageResponse } from './message'
import type { ChatUIMessage } from './types'

export type ConversationProps = {
  children: ReactNode
  className?: string
}

export const Conversation = ({ children, className }: ConversationProps) => (
  <View className={`flex-1 bg-background ${className ?? ''}`}>{children}</View>
)

export type ConversationEmptyStateProps = {
  title?: string
  description?: string
  icon?: ReactNode
  className?: string
}

export const ConversationEmptyState = ({
  title = 'Start a conversation',
  description = 'Type a message below to begin.',
  icon,
  className,
}: ConversationEmptyStateProps) => (
  <View className={`items-center justify-center gap-2 px-8 py-16 ${className ?? ''}`}>
    {icon}
    <Text className="text-center text-lg font-semibold text-foreground">{title}</Text>
    {description ? (
      <Text className="text-center text-sm leading-5 text-muted-foreground">{description}</Text>
    ) : null}
  </View>
)

export type ConversationContentProps = {
  messages: ChatUIMessage[]
  renderItem?: ListRenderItem<ChatUIMessage>
} & Omit<FlashListProps<ChatUIMessage>, 'data' | 'renderItem'>

const DefaultMessage = memo(({ message }: { message: ChatUIMessage }) => (
  <Message role={message.role} className="mb-4">
    <MessageContent role={message.role}>
      <MessageResponse message={message} />
    </MessageContent>
  </Message>
))

/**
 * FlashList-backed transcript. `maintainVisibleContentPosition` handles list
 * additions; the raf-throttled scroll keeps streamed text growth pinned
 * without a JS scroll call per delta and without fighting a user who scrolled up.
 */
export const ConversationContent = ({
  messages,
  renderItem,
  contentContainerStyle,
  onScroll,
  ...listProps
}: ConversationContentProps) => {
  const listRef = useRef<FlashListRef<ChatUIMessage>>(null)
  const stickToBottom = useRef(true)
  const scrollFrame = useRef<number | null>(null)

  useEffect(() => {
    if (!stickToBottom.current || messages.length === 0 || scrollFrame.current !== null) return
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null
      listRef.current?.scrollToEnd({ animated: false })
    })
  }, [messages])

  useEffect(
    () => () => {
      if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current)
    },
    [],
  )

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
    const distance = contentSize.height - (contentOffset.y + layoutMeasurement.height)
    stickToBottom.current = distance < 96
    onScroll?.(event)
  }

  return (
    <FlashList
      ref={listRef}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={32}
      maintainVisibleContentPosition={{
        autoscrollToBottomThreshold: 0.25,
        animateAutoScrollToBottom: false,
      }}
      contentContainerStyle={[
        { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
        contentContainerStyle,
      ]}
      {...listProps}
      data={messages}
      renderItem={renderItem ?? (({ item }) => <DefaultMessage message={item} />)}
      keyExtractor={(item) => item.id}
      onScroll={handleScroll}
    />
  )
}
