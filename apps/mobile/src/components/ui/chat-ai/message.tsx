import { memo, type ReactNode } from 'react'
import { View } from 'react-native'
import type { FileUIPart } from 'ai'

import { Text } from '@/components/ui/text'
import { MarkdownView } from '@/components/markdown-view'
import { isFilePart, isToolPart, type ChatPart, type ChatUIMessage } from './types'

type ReasoningPart = Extract<ChatPart, { type: 'reasoning' }>
type ToolPart = Extract<ChatPart, { type: 'data-tool' }>

export type MessageProps = {
  role: ChatUIMessage['role']
  children: ReactNode
  className?: string
}

/** Row-level wrapper: decides the horizontal alignment of a transcript row. */
export const Message = memo(({ role, children, className }: MessageProps) => {
  const alignment = role === 'user' ? 'items-end' : role === 'system' ? 'items-center' : 'items-stretch'
  return <View className={`w-full ${alignment} ${className ?? ''}`}>{children}</View>
})

export type MessageContentProps = {
  role?: ChatUIMessage['role']
  children: ReactNode
  className?: string
}

/** The user bubble is the only filled message surface; assistant text stays open. */
export const MessageContent = memo(
  ({ role = 'assistant', children, className }: MessageContentProps) => (
    <View
      className={
        role === 'user'
          ? `max-w-[85%] rounded-2xl rounded-br-md bg-primary/10 px-3.5 py-2.5 ${className ?? ''}`
          : `w-full ${className ?? ''}`
      }
    >
      {children}
    </View>
  ),
)

export type MessageResponseProps = {
  message: ChatUIMessage
  renderReasoning?: (part: ReasoningPart) => ReactNode
  renderTool?: (part: ToolPart) => ReactNode
  renderFile?: (part: FileUIPart) => ReactNode
}

/**
 * Renders ChatAI parts. Plain text goes through the internal Markdown renderer;
 * domain parts (reasoning, tools, images) are supplied by the transcript row so
 * ChatAI stays a presentation shell instead of knowing the workspace protocol.
 */
export const MessageResponse = memo(
  ({ message, renderReasoning, renderTool, renderFile }: MessageResponseProps) => {
    if (message.parts.length === 0) {
      return (
        <View className="flex-row items-center gap-2 py-1">
          <Text className="text-[15px] leading-6 text-muted-foreground">
            {message.metadata?.streaming ? 'Thinking…' : 'No content'}
          </Text>
        </View>
      )
    }

    return (
      <View className="w-full gap-1.5">
        {message.parts.map((part, index) => {
          if (part.type === 'text') {
            return part.text ? <MarkdownView key={`text-${index}`} text={part.text} /> : null
          }
          if (part.type === 'reasoning') {
            return renderReasoning ? (
              <View key={`reasoning-${index}`}>{renderReasoning(part)}</View>
            ) : null
          }
          if (isToolPart(part)) {
            return renderTool ? <View key={`tool-${part.id ?? index}`}>{renderTool(part)}</View> : null
          }
          if (isFilePart(part)) {
            return renderFile ? <View key={`file-${index}`}>{renderFile(part)}</View> : null
          }
          return null
        })}
      </View>
    )
  },
)
