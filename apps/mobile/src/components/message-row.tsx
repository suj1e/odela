import { memo } from 'react'
import { Text, View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'

import type { Message, Tool } from '../workspace/types'
import { MarkdownView } from './markdown-view'
import { ThinkingRow } from './thinking-row'
import { ToolRow } from './tool-row'
import { RichImage } from './rich-image'

export const MessageRow = memo(({
  message,
  toolsById,
}: {
  message: Message
  toolsById: Map<string, Tool>
}) => {
  if (message.role === 'user') {
    const text = message.parts
      .filter((part) => part.type === 'text')
      .map((part) => part.text ?? '')
      .join('')
    return (
      <View style={styles.userRow}>
        {text ? (
          <View style={styles.userBubble}>
            <Text style={styles.userText}>{text}</Text>
          </View>
        ) : null}
        {message.parts.map((part) =>
          part.type === 'image' && part.image ? <RichImage key={part.id} image={part.image} /> : null
        )}
      </View>
    )
  }

  if (message.role === 'system') {
    const text = message.parts
      .filter((part) => part.type === 'text')
      .map((part) => part.text ?? '')
      .join('\n')
    return (
      <View style={styles.systemRow}>
        <Text style={styles.systemText}>{text}</Text>
      </View>
    )
  }

  return (
    <View style={styles.assistantRow}>
      {message.parts.map((part) => {
        if (part.type === 'text') {
          return part.text ? <MarkdownView key={part.id} text={part.text} /> : null
        }
        if (part.type === 'thinking') {
          return part.text ? <ThinkingRow key={part.id} text={part.text} /> : null
        }
        if (part.type === 'image') {
          return part.image ? <RichImage key={part.id} image={part.image} /> : null
        }
        const tool = part.toolCallId ? toolsById.get(part.toolCallId) : undefined
        if (tool) return <ToolRow key={part.id} tool={tool} />
        return (
          <View key={part.id} style={styles.toolPart}>
            <Text style={styles.toolPartText} numberOfLines={1}>
              {part.toolName ?? 'Tool call'}
            </Text>
          </View>
        )
      })}
    </View>
  )
})

export const DraftRow = ({ text, thinking }: { text: string; thinking: string }) => (
  <View style={styles.assistantRow}>
    {thinking ? <ThinkingRow text={thinking} live /> : null}
    {text ? <MarkdownView text={text} /> : <View style={styles.typing} />}
  </View>
)

export const LiveToolList = ({ tools }: { tools: Tool[] }) =>
  tools.length ? (
    <View style={styles.toolList}>
      {tools.map((tool) => (
        <ToolRow key={tool.id} tool={tool} />
      ))}
    </View>
  ) : null

const styles = StyleSheet.create((theme) => ({
  userRow: {
    alignItems: 'flex-end',
    marginBottom: theme.spacing.md,
  },
  userBubble: {
    maxWidth: '86%',
    backgroundColor: theme.colors.userBubble,
    borderRadius: theme.radii.lg,
    borderBottomRightRadius: theme.radii.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  userText: {
    color: theme.colors.text,
    fontSize: theme.typography.body,
    lineHeight: 22,
  },
  assistantRow: {
    marginBottom: theme.spacing.md,
  },
  systemRow: {
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  systemText: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    textAlign: 'center',
  },
  toolPart: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.stateHover,
    borderRadius: theme.radii.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 3,
    marginBottom: 4,
  },
  toolPartText: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    fontFamily: 'monospace',
  },
  typing: {
    width: 36,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.stateActive,
    marginTop: 2,
  },
  toolList: {
    marginTop: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
  },
}))
