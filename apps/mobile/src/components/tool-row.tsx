import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { AlertTriangle, Check, ChevronDown, ChevronRight, X } from 'lucide-react-native'

import { Pressable } from '@/components/ui/pressable'
import { Text } from '@/components/ui/text'
import type { Tool } from '../workspace/types'
import { useChatTokens } from './chat-tokens'
import { RichImage } from './rich-image'

const statusLabel: Record<Tool['status'], string> = {
  running: 'Running',
  completed: 'Done',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

const previewOf = (tool: Tool): string => {
  if (!tool.input) return ''
  try {
    const value = tool.input as Record<string, unknown>
    const first = Object.values(value)[0]
    if (typeof first === 'string') return first.replace(/\s+/g, ' ').trim().slice(0, 120)
    return JSON.stringify(value).slice(0, 120)
  } catch {
    return ''
  }
}

const formatJson = (value: unknown): string => {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export const ToolRow = ({ tool }: { tool: Tool }) => {
  const [open, setOpen] = useState(false)
  const { mutedForeground, primary, destructive, success } = useChatTokens()
  const color =
    tool.status === 'failed'
      ? destructive
      : tool.status === 'running'
        ? primary
        : tool.status === 'completed'
          ? success
          : mutedForeground
  const Chevron = open ? ChevronDown : ChevronRight
  const title = tool.intent || tool.name
  const preview = previewOf(tool)
  const Icon = tool.status === 'failed' ? AlertTriangle : tool.status === 'completed' ? Check : X

  return (
    <View className="mb-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${statusLabel[tool.status]}`}
        accessibilityState={{ expanded: open }}
        hitSlop={4}
        onPress={() => setOpen((value) => !value)}
        className="min-h-9 flex-row items-center gap-2 py-1"
      >
        {tool.status === 'running' ? (
          <ActivityIndicator size="small" color={primary} />
        ) : (
          <Icon size={14} color={color} />
        )}
        <Text className="flex-1 text-[13px] font-medium text-foreground" numberOfLines={1}>
          {title}
        </Text>
        <Text className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {statusLabel[tool.status]}
        </Text>
        <Chevron size={14} color={mutedForeground} />
      </Pressable>

      {!open && preview ? (
        <Text className="pb-1 pl-6 text-xs text-muted-foreground" numberOfLines={1}>
          {preview}
        </Text>
      ) : null}

      {tool.images?.length ? (
        <View className="gap-2 pb-1 pl-6 pt-1">
          {tool.images.map((image, index) => (
            <RichImage key={`${tool.id}-image-${index}`} image={image} />
          ))}
        </View>
      ) : null}

      {open ? (
        <View className="mb-1 gap-3 rounded-xl bg-muted p-3">
          {tool.input ? (
            <View className="gap-1">
              <Text className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Input
              </Text>
              <Text selectable className="font-mono text-xs leading-5 text-foreground">
                {formatJson(tool.input)}
              </Text>
            </View>
          ) : null}
          {tool.result ? (
            <View className="gap-1">
              <Text className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Result
              </Text>
              <Text selectable className="font-mono text-xs leading-5 text-foreground">
                {formatJson(tool.result)}
              </Text>
            </View>
          ) : null}
          {!tool.input && !tool.result ? (
            <Text className="text-xs text-muted-foreground">No arguments or result reported.</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}
