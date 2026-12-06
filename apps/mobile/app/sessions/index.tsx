import { memo, useMemo } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { formatDistanceToNow } from 'date-fns'
import { ChevronRight, FolderOpen, Plus, RefreshCw, Settings, WifiOff } from 'lucide-react-native'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { StatusPill } from '../../src/components/status-pill'
import { useWorkspaceClient } from '../../src/hooks/use-workspace-client'
import { useSessionListSync } from '../../src/hooks/use-session-list-sync'
import { usePairStore } from '../../src/store/pair-store'
import { errorMessage } from '../../src/workspace/client'
import { connectionKey } from '../../src/workspace/pair'
import type { Session } from '../../src/workspace/types'

const relativeTime = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return formatDistanceToNow(date, { addSuffix: true })
  } catch {
    return ''
  }
}

const SessionCard = memo(({ session, onPress }: { session: Session; onPress: () => void }) => {
  const { theme } = useUnistyles()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open session ${session.title || session.cwd}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardTop}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {session.title?.trim() || 'Untitled session'}
        </Text>
        <ChevronRight size={16} color={theme.colors.textFaint} />
      </View>
      <View style={styles.cardMeta}>
        <FolderOpen size={13} color={theme.colors.textFaint} />
        <Text style={styles.cwd} numberOfLines={1}>
          {session.cwd}
        </Text>
      </View>
      <View style={styles.cardFooter}>
        <StatusPill status={session.status} />
        {session.model ? <Text style={styles.model}>{session.model}</Text> : null}
        <Text style={styles.time}>{relativeTime(session.createdAt)}</Text>
        {!session.connected ? <WifiOff size={12} color={theme.colors.textFaint} /> : null}
      </View>
    </Pressable>
  )
})

export default function SessionsScreen() {
  const router = useRouter()
  const { theme } = useUnistyles()
  const pair = usePairStore((state) => state.pair)
  const client = useWorkspaceClient()
  const queryClient = useQueryClient()
  useSessionListSync(queryClient)

  const queryKey = useMemo(() => ['sessions', pair ? connectionKey(pair) : 'none'] as const, [pair])

  const query = useQuery({
    queryKey,
    queryFn: () => client!.listSessions(),
    enabled: Boolean(client),
    refetchInterval: 60_000,
  })

  const sessions = useMemo(() => {
    const rows = query.data?.sessions ?? []
    return rows
      .slice()
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
  }, [query.data])

  const openSession = (session: Session) => {
    router.push({ pathname: '/sessions/[id]', params: { id: session.id } })
  }

  const renderItem = ({ item }: ListRenderItemInfo<Session>) => (
    <SessionCard session={item} onPress={() => openSession(item)} />
  )

  const error = query.isError ? errorMessage(query.error) : null

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlashList
        data={sessions}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshing={query.isRefetching && !query.isLoading}
        onRefresh={() => void query.refetch()}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.headerRow}>
              <View>
                <Text style={styles.eyebrow}>odela · {pair?.name ?? 'desktop'}</Text>
                <Text style={styles.title}>Sessions</Text>
              </View>
              <View style={styles.headerActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="New session"
                  onPress={() => router.push('/sessions/new')}
                  style={({ pressed }) => [styles.iconButton, pressed && styles.cardPressed]}
                >
                  <Plus size={19} color={theme.colors.text} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Settings"
                  onPress={() => router.push('/settings')}
                  style={({ pressed }) => [styles.iconButton, pressed && styles.cardPressed]}
                >
                  <Settings size={19} color={theme.colors.text} />
                </Pressable>
              </View>
            </View>

            {error ? (
              <View style={styles.errorCard}>
                <View style={styles.errorTitleRow}>
                  <WifiOff size={15} color={theme.colors.danger} />
                  <Text style={styles.errorTitle}>Cannot reach the desktop</Text>
                </View>
                <Text style={styles.errorText}>{error}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void query.refetch()}
                  style={({ pressed }) => [styles.retry, pressed && styles.cardPressed]}
                >
                  <RefreshCw size={14} color={theme.colors.text} />
                  <Text style={styles.retryText}>Retry</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          query.isLoading ? (
            <View style={styles.empty}>
              <ActivityIndicator color={theme.colors.brand} />
              <Text style={styles.emptyText}>Loading sessions…</Text>
            </View>
          ) : error ? null : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No sessions yet</Text>
              <Text style={styles.emptyText}>
                Start a session on the desktop app; it will appear here.
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          sessions.length ? (
            <Text style={styles.footer}>
              {pair?.protocolVersion ? `Pairing protocol ${pair.protocolVersion} · ` : ''}
              LAN plaintext MVP
            </Text>
          ) : null
        }
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create((theme) => ({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.canvas,
  },
  listContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
  },
  header: {
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
    gap: theme.spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  eyebrow: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  title: {
    color: theme.colors.text,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.6,
    marginTop: 2,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: theme.radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  errorCard: {
    borderWidth: 1,
    borderColor: theme.colors.danger,
    backgroundColor: theme.colors.dangerSoft,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  errorTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  errorTitle: {
    color: theme.colors.danger,
    fontWeight: '700',
    fontSize: theme.typography.label,
  },
  errorText: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.caption,
    lineHeight: 17,
  },
  retry: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 6,
    borderRadius: theme.radii.pill,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
  },
  retryText: {
    color: theme.colors.text,
    fontSize: theme.typography.caption,
    fontWeight: '600',
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  cardPressed: {
    opacity: 0.72,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  cardTitle: {
    flex: 1,
    color: theme.colors.text,
    fontSize: theme.typography.heading,
    fontWeight: '600',
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cwd: {
    flex: 1,
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    fontFamily: 'monospace',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginTop: 2,
  },
  model: {
    flex: 1,
    color: theme.colors.textMuted,
    fontSize: theme.typography.caption,
  },
  time: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.xxl,
    paddingHorizontal: theme.spacing.xl,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: theme.typography.heading,
    fontWeight: '600',
  },
  emptyText: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.label,
    textAlign: 'center',
    lineHeight: 19,
  },
  footer: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    textAlign: 'center',
    paddingVertical: theme.spacing.lg,
  },
}))
