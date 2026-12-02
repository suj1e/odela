import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { AlertTriangle, Check, ChevronDown, ChevronRight, LoaderCircle, X } from 'lucide-react-native'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import type { Tool } from '../workspace/types'
import { RichImage } from './rich-image'

const statusIcon = (status: Tool['status']) => {
  switch (status) {
    case 'running':
      return LoaderCircle
    case 'completed':
      return Check
    case 'failed':
      return AlertTriangle
    default:
      return X
  }
}

const previewOf = (tool: Tool): string => {
  if (tool.intent) return tool.intent
  if (!tool.input) return ''
  try {
    return Object.entries(tool.input)
      .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
      .join('  ')
  } catch {
    return ''
  }
}

const formatJson = (value: unknown): string => {
  try {
    const text = JSON.stringify(value, null, 2)
    return text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text
  } catch {
    return String(value)
  }
}

export const ToolRow = ({ tool }: { tool: Tool }) => {
  const [open, setOpen] = useState(false)
  const { theme } = useUnistyles()
  const Icon = statusIcon(tool.status)
  const Chevron = open ? ChevronDown : ChevronRight
  const color =
    tool.status === 'failed'
      ? theme.colors.danger
      : tool.status === 'running'
        ? theme.colors.brand
        : theme.colors.textFaint
  const title = tool.intent || tool.name
  const preview = previewOf(tool)

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <Icon size={13} color={color} />
        <Text style={styles.name} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.status}>{tool.status}</Text>
        <Chevron size={13} color={theme.colors.textFaint} />
      </Pressable>
      {!open && preview ? (
        <Text style={styles.preview} numberOfLines={1}>
          {preview}
        </Text>
      ) : null}
      {tool.images?.length ? (
        <View style={styles.images}>
          {tool.images.map((image, index) => (
            <RichImage key={`${tool.id}-image-${index}`} image={image} />
          ))}
        </View>
      ) : null}
      {open ? (
        <View style={styles.body}>
          {tool.input ? <Text style={styles.code}>{formatJson(tool.input)}</Text> : null}
          {tool.result ? <Text style={styles.code}>{formatJson(tool.result)}</Text> : null}
          {!tool.input && !tool.result ? (
            <Text style={styles.empty}>No arguments or result reported.</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create((theme) => ({
  wrap: {
    marginBottom: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  pressed: {
    opacity: 0.6,
  },
  name: {
    flex: 1,
    color: theme.colors.textMuted,
    fontSize: theme.typography.label,
    fontWeight: '500',
  },
  status: {
    color: theme.colors.textFaint,
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  preview: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    paddingLeft: 19,
    paddingBottom: 2,
  },
  body: {
    marginLeft: 19,
    gap: 6,
    paddingVertical: 4,
  },
  code: {
    color: theme.colors.textMuted,
    backgroundColor: theme.colors.codeBg,
    borderRadius: theme.radii.sm,
    padding: theme.spacing.sm,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'monospace',
  },
  empty: {
    color: theme.colors.textFaint,
    fontSize: 12,
  },
  images: {
    marginLeft: 19,
    marginTop: 4,
    marginBottom: 4,
  },
}))
