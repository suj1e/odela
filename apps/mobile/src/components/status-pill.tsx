import { StyleSheet, useUnistyles } from 'react-native-unistyles'
import { Text, View } from 'react-native'

import { statusColor } from '../theme'

const labels: Record<string, string> = {
  idle: 'Idle',
  working: 'Working',
  done: 'Done',
  blocked: 'Blocked',
  error: 'Error',
}

export const StatusPill = ({ status }: { status: string }) => {
  const { theme } = useUnistyles()
  const color = statusColor(theme, status)
  return (
    <View style={styles.pill}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.label}>{labels[status] ?? status}</Text>
    </View>
  )
}

const styles = StyleSheet.create((theme) => ({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 3,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.stateHover,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  label: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.caption,
    fontWeight: '600',
  },
}))
