import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

export const ThinkingRow = ({ text, live = false }: { text: string; live?: boolean }) => {
  const [open, setOpen] = useState(false)
  const { theme } = useUnistyles()
  const Icon = open ? ChevronDown : ChevronRight
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <Icon size={13} color={theme.colors.textFaint} />
        <Text style={styles.title}>{live ? 'Thinking…' : 'Thinking'}</Text>
        {!open && text ? (
          <Text style={styles.preview} numberOfLines={1}>
            {text.replace(/\s+/g, ' ').trim()}
          </Text>
        ) : null}
      </Pressable>
      {open && text ? <Text style={styles.body}>{text}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create((theme) => ({
  wrap: {
    marginBottom: theme.spacing.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 3,
  },
  pressed: {
    opacity: 0.6,
  },
  title: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  preview: {
    flex: 1,
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    opacity: 0.8,
  },
  body: {
    color: theme.colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    paddingLeft: 19,
    paddingTop: 2,
    paddingBottom: theme.spacing.xs,
  },
}))
