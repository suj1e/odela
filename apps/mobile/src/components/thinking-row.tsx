import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { ChevronDown, ChevronRight, Sparkles } from 'lucide-react-native'

import { Pressable } from '@/components/ui/pressable'
import { Text } from '@/components/ui/text'
import { useChatTokens } from './chat-tokens'

export const ThinkingRow = ({ text, live = false }: { text: string; live?: boolean }) => {
  const [open, setOpen] = useState(false)
  const { mutedForeground } = useChatTokens()
  const Icon = open ? ChevronDown : ChevronRight
  const preview = text.replace(/\s+/g, ' ').trim()

  return (
    <View className="mb-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={live ? 'Live reasoning' : 'Reasoning'}
        accessibilityState={{ expanded: open }}
        hitSlop={4}
        onPress={() => setOpen((value) => !value)}
        className="min-h-9 flex-row items-center gap-1.5 py-1"
      >
        <Sparkles size={12} color={mutedForeground} />
        <Text className="text-xs font-semibold tracking-wide text-muted-foreground">
          {live ? 'Thinking…' : 'Thinking'}
        </Text>
        {live ? <ActivityIndicator size="small" color={mutedForeground} /> : null}
        {!open && preview ? (
          <Text className="flex-1 text-xs text-muted-foreground" numberOfLines={1}>
            {preview}
          </Text>
        ) : null}
        <Icon size={14} color={mutedForeground} />
      </Pressable>
      {open && text ? (
        <Text selectable className="pb-2 pl-5 text-[13px] leading-5 text-muted-foreground">
          {text}
        </Text>
      ) : null}
    </View>
  )
}
