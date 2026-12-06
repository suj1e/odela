import { memo } from 'react'
import { View } from 'react-native'

import { Message, MessageContent, MessageResponse } from './ui/chat-ai/message'
import { isFilePart, type ChatUIMessage } from './ui/chat-ai/types'
import { Text } from './ui/text'
import { ThinkingRow } from './thinking-row'
import { ToolRow } from './tool-row'
import { RichImage } from './rich-image'
import type { Tool } from '../workspace/types'
import { filePartToInlineImage } from '../workspace/message-adapter'

export const MessageRow = memo(({ message }: { message: ChatUIMessage }) => {
  if (message.role === 'user') {
    const text = message.parts
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('')
      .trim()
    const images = message.parts.flatMap((part) => {
      if (!isFilePart(part)) return []
      const image = filePartToInlineImage(part)
      return image ? [image] : []
    })

    return (
      <Message role="user" className="mb-4 gap-1.5">
        {text ? (
          <MessageContent role="user">
            <Text selectable className="text-[15px] leading-6 text-foreground">
              {text}
            </Text>
          </MessageContent>
        ) : null}
        {images.map((image, index) => (
          <RichImage key={`${message.id}-image-${index}`} image={image} align="end" />
        ))}
      </Message>
    )
  }

  if (message.role === 'system') {
    const text = message.parts
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('\n')
      .trim()
    if (!text) return null
    return (
      <Message role="system" className="mb-4">
        <Text selectable className="px-6 text-center text-xs leading-5 text-muted-foreground">
          {text}
        </Text>
      </Message>
    )
  }

  const empty = message.parts.length === 0
  if (empty && !message.metadata?.streaming) return null

  return (
    <Message role="assistant" className="mb-4">
      {empty ? (
        <View
          accessibilityLabel="Waiting for response"
          className="flex-row items-center gap-1.5 py-2"
        >
          <View className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />
          <View className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
          <View className="h-1.5 w-1.5 rounded-full bg-muted-foreground/80" />
        </View>
      ) : (
        <MessageResponse
          message={message}
          renderReasoning={(part) => (
            <ThinkingRow text={part.text} live={part.state === 'streaming'} />
          )}
          renderTool={(part) =>
            part.data.tool ? (
              <ToolRow tool={part.data.tool} />
            ) : (
              <View className="mb-1 self-start rounded-md bg-muted px-2 py-1">
                <Text className="font-mono text-xs text-muted-foreground" numberOfLines={1}>
                  {part.data.name}
                </Text>
              </View>
            )
          }
          renderFile={(part) => {
            const image = filePartToInlineImage(part)
            return image ? <RichImage image={image} /> : null
          }}
        />
      )}
    </Message>
  )
})

export const LiveToolList = ({ tools }: { tools: Tool[] }) =>
  tools.length ? (
    <View className="mt-2 border-t border-border pt-2">
      <Text className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Activity
      </Text>
      {tools.map((tool) => (
        <ToolRow key={tool.id} tool={tool} />
      ))}
    </View>
  ) : null
