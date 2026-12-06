import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { formatDistanceToNow } from 'date-fns'
import {
  ChevronRight,
  FolderOpen,
  Plus,
  Search,
  Settings,
  WifiOff,
  X,
} from 'lucide-react-native'

import { StatusPill } from '@/components/status-pill'
import { ActionButton, IconButton } from '@/components/sessions/buttons'
import { ErrorNotice } from '@/components/sessions/error-notice'
import { useIconColor } from '@/components/sessions/icon-color'
import { projectName } from '@/components/sessions/paths'
import { Box } from '@/components/ui/box'
import { HStack } from '@/components/ui/hstack'
import { Input, InputField, InputSlot } from '@/components/ui/input'
import { Pressable } from '@/components/ui/pressable'
import { Text } from '@/components/ui/text'
import { VStack } from '@/components/ui/vstack'
import { useSessionListSync } from '@/hooks/use-session-list-sync'
import { useWorkspaceClient } from '@/hooks/use-workspace-client'
import { usePairStore } from '@/store/pair-store'
import { errorMessage } from '@/workspace/client'
import { connectionKey } from '@/workspace/pair'
import type { Session } from '@/workspace/types'

const relativeTime = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return formatDistanceToNow(date, { addSuffix: true })
  } catch {
    return ''
  }
}

type Row =
  | { kind: 'header'; key: string; cwd: string; count: number }
  | { kind: 'session'; key: string; session: Session; first: boolean; last: boolean }

const shapeClass = (first: boolean, last: boolean): string => {
  if (first && last) return 'bg-card rounded-2xl border border-border'
  if (first) return 'bg-card rounded-t-2xl border-x border-t border-b border-border'
  if (last) return 'bg-card rounded-b-2xl border-x border-b border-border'
  return 'bg-card border-x border-b border-border'
}

interface SessionRowProps {
  session: Session
  first: boolean
  last: boolean
  onOpen: (session: Session) => void
}

const SessionRow = memo(function SessionRow({ session, first, last, onOpen }: SessionRowProps) {
  const muted = useIconColor('text-muted-foreground')

  return (
    <Box className="px-4">
      <Pressable
        className={`${shapeClass(first, last)} px-4 py-3 data-[active=true]:bg-muted`}
        accessibilityRole="button"
        accessibilityLabel={`Open session ${session.title?.trim() || session.cwd}`}
        onPress={() => onOpen(session)}
      >
        <HStack className="items-center gap-3">
          <VStack className="flex-1 gap-1.5">
            <HStack className="items-center gap-2">
              <Text
                className="flex-1 text-[15px] font-semibold text-foreground"
                numberOfLines={1}
              >
                {session.title?.trim() || 'Untitled session'}
              </Text>
              <Text className="text-[11px] text-muted-foreground">
                {relativeTime(session.createdAt)}
              </Text>
            </HStack>
            <HStack className="items-center gap-2">
              <StatusPill status={session.status} />
              {session.model ? (
                <Text className="flex-1 text-xs text-muted-foreground" numberOfLines={1}>
                  {session.model}
                </Text>
              ) : (
                <Box className="flex-1" />
              )}
              {!session.connected ? <WifiOff size={13} color={muted} /> : null}
            </HStack>
          </VStack>
          <ChevronRight size={16} color={muted} />
        </HStack>
      </Pressable>
    </Box>
  )
})

function SessionGroupHeader({ cwd, count }: { cwd: string; count: number }) {
  const folder = useIconColor('text-muted-foreground')

  return (
    <Box className="bg-background px-4 pb-2 pt-5">
      <HStack className="items-center gap-2">
        <FolderOpen size={14} color={folder} />
        <Text className="flex-1 text-[13px] font-semibold text-foreground" numberOfLines={1}>
          {projectName(cwd)}
        </Text>
        <Text className="text-[11px] text-muted-foreground">
          {count} {count === 1 ? 'session' : 'sessions'}
        </Text>
      </HStack>
      <Text className="mt-0.5 pl-[22px] text-[11px] text-muted-foreground" numberOfLines={1}>
        {cwd}
      </Text>
    </Box>
  )
}

function LoadingRows() {
  return (
    <VStack className="gap-3 px-4 pt-6">
      {[0, 1, 2].map((index) => (
        <Box key={index} className="h-[68px] rounded-2xl bg-muted" />
      ))}
    </VStack>
  )
}

interface EmptyStateProps {
  searching: boolean
  paired: boolean
  onPrimary: () => void
  onClearSearch: () => void
}

function EmptyState({ searching, paired, onPrimary, onClearSearch }: EmptyStateProps) {
  const icon = useIconColor('text-muted-foreground')

  if (searching) {
    return (
      <VStack className="items-center gap-3 px-8 pt-14">
        <Box className="h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Search size={20} color={icon} />
        </Box>
        <Text className="text-[17px] font-semibold text-foreground">No matching sessions</Text>
        <Text className="text-center text-sm leading-5 text-muted-foreground">
          Try a different title, folder, or agent.
        </Text>
        <ActionButton
          label="Clear search"
          variant="secondary"
          className="mt-1 self-center px-5"
          onPress={onClearSearch}
        />
      </VStack>
    )
  }

  return (
    <VStack className="items-center gap-3 px-8 pt-14">
      <Box className="h-12 w-12 items-center justify-center rounded-full bg-muted">
        <FolderOpen size={20} color={icon} />
      </Box>
      <Text className="text-[17px] font-semibold text-foreground">No sessions yet</Text>
      <Text className="text-center text-sm leading-5 text-muted-foreground">
        {paired
          ? 'Start a session from your phone or the desktop; it will appear here as soon as it opens.'
          : 'Pair your desktop to browse and start sessions from your phone.'}
      </Text>
      <ActionButton
        label={paired ? 'New session' : 'Pair a desktop'}
        className="mt-1 self-center px-5"
        onPress={onPrimary}
      />
    </VStack>
  )
}

export default function SessionsScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const pair = usePairStore((state) => state.pair)
  const client = useWorkspaceClient()
  const queryClient = useQueryClient()
  useSessionListSync(queryClient)

  const primaryForeground = useIconColor('text-primary-foreground')
  const foreground = useIconColor('text-foreground')
  const muted = useIconColor('text-muted-foreground')
  const destructive = useIconColor('text-destructive')

  const [search, setSearch] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const deferredSearch = useDeferredValue(search)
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

  const filtered = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase()
    if (!term) return sessions
    return sessions.filter((session) => {
      const haystack = [session.title, session.cwd, session.model, session.harnessId, session.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(term)
    })
  }, [deferredSearch, sessions])

  const rows = useMemo(() => {
    const groups = new Map<string, Session[]>()
    for (const session of filtered) {
      const group = groups.get(session.cwd)
      if (group) group.push(session)
      else groups.set(session.cwd, [session])
    }

    const ordered = [...groups.entries()].sort((left, right) => {
      const leftLatest = new Date(left[1][0]?.createdAt ?? 0).getTime()
      const rightLatest = new Date(right[1][0]?.createdAt ?? 0).getTime()
      return rightLatest - leftLatest
    })

    const attention = (session: Session): number => {
      switch (session.status) {
        case 'blocked':
          return 0
        case 'error':
          return 1
        case 'working':
          return 2
        case 'idle':
          return 3
        case 'done':
          return 4
        default:
          return 5
      }
    }

    const next: Row[] = []
    for (const [cwd, group] of ordered) {
      group.sort(
        (left, right) =>
          attention(left) - attention(right) ||
          new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
      )
      next.push({ kind: 'header', key: `header:${cwd}`, cwd, count: group.length })
      group.forEach((session, index) => {
        next.push({
          kind: 'session',
          key: session.id,
          session,
          first: index === 0,
          last: index === group.length - 1,
        })
      })
    }
    return next
  }, [filtered])

  const stickyIndices = useMemo(
    () => rows.reduce<number[]>((indices, row, index) => {
      if (row.kind === 'header') indices.push(index)
      return indices
    }, []),
    [rows],
  )

  const openSession = useCallback(
    (session: Session) => {
      router.push({ pathname: '/sessions/[id]', params: { id: session.id } })
    },
    [router],
  )

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Row>) => {
      if (item.kind === 'header') {
        return <SessionGroupHeader cwd={item.cwd} count={item.count} />
      }
      return (
        <SessionRow
          session={item.session}
          first={item.first}
          last={item.last}
          onOpen={openSession}
        />
      )
    },
    [openSession],
  )

  const error = query.isError ? errorMessage(query.error) : null
  const hasSearch = search.trim().length > 0

  const refresh = () => {
    setRefreshing(true)
    void query.refetch().finally(() => setRefreshing(false))
  }

  const header = (
    <VStack className="gap-3 px-4 pb-1 pt-2">
      <HStack className="items-start justify-between gap-4">
        <VStack className="flex-1">
          <Text className="text-[32px] font-bold tracking-tight text-foreground">Sessions</Text>
          <HStack className="mt-1 items-center gap-1.5">
            <Box
              className={`h-1.5 w-1.5 rounded-full ${
                error ? 'bg-destructive' : pair ? 'bg-success' : 'bg-blocked'
              }`}
            />
            <Text className="text-xs text-muted-foreground">
              {error
                ? 'Offline'
                : pair
                  ? `Connected to ${pair.name ?? 'desktop'}`
                  : 'Not paired'}
              {sessions.length ? ` · ${sessions.length} total` : ''}
            </Text>
          </HStack>
        </VStack>
        <HStack className="items-center gap-2">
          <IconButton
            label="New session"
            variant="default"
            onPress={() => router.push('/sessions/new')}
            className="rounded-full"
          >
            <Plus size={20} color={primaryForeground} />
          </IconButton>
          <IconButton
            label="Settings"
            variant="ghost"
            onPress={() => router.push('/settings')}
          >
            <Settings size={20} color={foreground} />
          </IconButton>
        </HStack>
      </HStack>

      {error ? (
        <ErrorNotice
          title="Cannot reach the desktop"
          message={error}
          icon={<WifiOff size={15} color={destructive} />}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {sessions.length ? (
        <Input className="min-h-11 rounded-xl border-border bg-card">
          <Search size={16} color={muted} />
          <InputField
            value={search}
            onChangeText={setSearch}
            placeholder="Search sessions"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search sessions"
            className="text-[15px]"
          />
          {hasSearch ? (
            <InputSlot
              onPress={() => setSearch('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={6}
              className="h-9 w-9"
            >
              <X size={16} color={muted} />
            </InputSlot>
          ) : null}
        </Input>
      ) : null}
    </VStack>
  )

  return (
    <Box className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <FlashList
        data={rows}
        renderItem={renderItem}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        stickyHeaderIndices={stickyIndices}
        contentContainerStyle={{ paddingBottom: 32 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshing={refreshing}
        onRefresh={refresh}
        ListHeaderComponent={header}
        ListEmptyComponent={
          query.isLoading ? (
            <LoadingRows />
          ) : error && !sessions.length ? null : (
            <EmptyState
              searching={hasSearch}
              paired={Boolean(pair)}
              onPrimary={() => router.push(pair ? '/sessions/new' : '/pair')}
              onClearSearch={() => setSearch('')}
            />
          )
        }
        ListFooterComponent={
          rows.length ? (
            <Text className="py-5 text-center text-[11px] text-muted-foreground">
              {pair?.protocolVersion ? `Pairing protocol ${pair.protocolVersion} · ` : ''}
              Local network · plaintext
            </Text>
          ) : null
        }
      />
    </Box>
  )
}
