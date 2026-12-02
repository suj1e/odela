import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type ScrollViewInstance,
  type NativeSyntheticEvent,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { ArrowLeft, Send, Square, Wifi, WifiOff, X } from 'lucide-react-native'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { DraftRow, LiveToolList, MessageRow } from '../../src/components/message-row'
import { StatusPill } from '../../src/components/status-pill'
import { UiRequestContent } from '../../src/components/ui-request-sheet'
import { useSessionStream } from '../../src/hooks/use-session-stream'
import { useWorkspaceClient } from '../../src/hooks/use-workspace-client'
import { useChatStore, type ConnectionStatus } from '../../src/store/chat-store'
import { usePairStore } from '../../src/store/pair-store'
import { errorMessage } from '../../src/workspace/client'

const connectionLabel = (connection: ConnectionStatus): string => {
  switch (connection) {
    case 'open':
      return 'Live'
    case 'connecting':
      return 'Connecting'
    case 'reconnecting':
      return 'Reconnecting'
    default:
      return 'Offline'
  }
}

export default function SessionScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>()
  const sessionId = Array.isArray(params.id) ? params.id[0] : params.id ?? null
  const router = useRouter()
  const queryClient = useQueryClient()
  const { theme } = useUnistyles()
  const insets = useSafeAreaInsets()
  const client = useWorkspaceClient()
  const pair = usePairStore((state) => state.pair)

  const session = useChatStore((state) => state.session)
  const messages = useChatStore((state) => state.messages)
  const tools = useChatStore((state) => state.tools)
  const streaming = useChatStore((state) => state.streaming)
  const activeTurnId = useChatStore((state) => state.activeTurnId)
  const uiRequests = useChatStore((state) => state.uiRequests)
  const connection = useChatStore((state) => state.connection)
  const streamError = useChatStore((state) => state.streamError)
  const snapshotError = useChatStore((state) => state.snapshotError)
  const notice = useChatStore((state) => state.notice)

  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [aborting, setAborting] = useState(false)

  const scrollRef = useRef<ScrollViewInstance>(null)
  const stickToBottom = useRef(true)
  const sheetRef = useRef<BottomSheetModal>(null)
  const activeRequest = uiRequests[0] ?? null

  useSessionStream(sessionId)

  useEffect(() => {
    if (!sessionId) return
    useChatStore.getState().reset(sessionId)
    setDraft('')
    setSendError(null)
  }, [sessionId])

  useEffect(() => {
    if (!client || !sessionId) return
    let cancelled = false
    useChatStore.getState().setSnapshotError(null)
    client
      .getSession(sessionId)
      .then(({ snapshot }) => {
        if (cancelled) return
        useChatStore.getState().hydrateSnapshot(snapshot)
        client.markSeen(sessionId).catch(() => undefined)
        queryClient.invalidateQueries({ queryKey: ['sessions'] }).catch(() => undefined)
      })
      .catch((failure: unknown) => {
        if (!cancelled) useChatStore.getState().setSnapshotError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [client, queryClient, sessionId])

  useEffect(() => {
    if (activeRequest) {
      sheetRef.current?.present()
    } else {
      sheetRef.current?.dismiss()
    }
  }, [activeRequest])

  useEffect(
    () => () => {
      sheetRef.current?.dismiss()
    },
    [],
  )

  const streamingDrafts = useMemo(() => Object.values(streaming), [streaming])

  const toolsById = useMemo(() => new Map(tools.map((tool) => [tool.id, tool])), [tools])

  const referencedTools = useMemo(() => {
    const ids = new Set<string>()
    for (const message of messages) {
      for (const part of message.parts) {
        if (part.toolCallId) ids.add(part.toolCallId)
      }
    }
    return ids
  }, [messages])

  const extraTools = useMemo(
    () => tools.filter((tool) => !referencedTools.has(tool.id)),
    [referencedTools, tools],
  )

  const isBusy = activeTurnId !== null || session?.status === 'working'
  const title = session?.title?.trim() || (session ? 'Session' : 'Loading session…')

  const send = async () => {
    const text = draft.trim()
    if (!client || !sessionId || !text || sending) return
    setSending(true)
    setSendError(null)
    try {
      await client.sendPrompt(sessionId, text)
      setDraft('')
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
      queryClient.invalidateQueries({ queryKey: ['sessions'] }).catch(() => undefined)
    } catch (failure) {
      setSendError(errorMessage(failure))
    } finally {
      setSending(false)
    }
  }

  const abort = async () => {
    if (!client || !sessionId || aborting) return
    setAborting(true)
    setSendError(null)
    try {
      await client.abort(sessionId, activeTurnId ?? undefined)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined)
    } catch (failure) {
      setSendError(errorMessage(failure))
    } finally {
      setAborting(false)
    }
  }

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
    const distance = contentSize.height - (contentOffset.y + layoutMeasurement.height)
    stickToBottom.current = distance < 96
  }

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.55}
        pressBehavior="none"
      />
    ),
    [],
  )

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to sessions"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={theme.colors.text} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.headerMeta}>
            {session ? <StatusPill status={session.status} /> : null}
            <View style={styles.connection}>
              {connection === 'open' ? (
                <Wifi size={11} color={theme.colors.success} />
              ) : (
                <WifiOff size={11} color={theme.colors.textFaint} />
              )}
              <Text style={styles.connectionText}>{connectionLabel(connection)}</Text>
            </View>
          </View>
        </View>
        {isBusy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abort active turn"
            onPress={() => void abort()}
            style={({ pressed }) => [styles.stopButton, pressed && styles.pressed]}
          >
            {aborting ? (
              <ActivityIndicator size="small" color={theme.colors.danger} />
            ) : (
              <Square size={15} color={theme.colors.danger} fill={theme.colors.danger} />
            )}
          </Pressable>
        ) : (
          <View style={styles.stopButtonPlaceholder} />
        )}
      </View>

      {session ? (
        <Text style={styles.cwd} numberOfLines={1}>
          {session.cwd}
        </Text>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={8}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          onScroll={onScroll}
          scrollEventThrottle={80}
          onContentSizeChange={() => {
            if (stickToBottom.current) scrollRef.current?.scrollToEnd({ animated: true })
          }}
        >
          {notice ? (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>{notice}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dismiss error"
                onPress={() => useChatStore.getState().setNotice(null)}
              >
                <X size={14} color={theme.colors.textMuted} />
              </Pressable>
            </View>
          ) : null}
          {streamError ? <Text style={styles.streamError}>{streamError}</Text> : null}
          {snapshotError ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>Could not load this session</Text>
              <Text style={styles.emptyText}>{snapshotError}</Text>
            </View>
          ) : null}

          {messages.map((message) => (
            <MessageRow key={message.id} message={message} toolsById={toolsById} />
          ))}
          {streamingDrafts.map((row) => (
            <DraftRow key={row.messageId} text={row.text} thinking={row.thinking} />
          ))}
          <LiveToolList tools={extraTools} />

          {!messages.length && !streamingDrafts.length && !snapshotError ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>
                {pair?.name ? `Connected to ${pair.name}` : 'Connected'}
              </Text>
              <Text style={styles.emptyText}>
                Send a prompt below. Approvals and questions appear in a sheet while the turn runs.
              </Text>
            </View>
          ) : null}
        </ScrollView>

        {sendError ? <Text style={styles.sendError}>{sendError}</Text> : null}

        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, theme.spacing.sm) }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask odela…"
            placeholderTextColor={theme.colors.textFaint}
            multiline
            style={styles.input}
            editable={Boolean(client)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send prompt"
            disabled={!draft.trim() || sending || !client}
            onPress={() => void send()}
            style={({ pressed }) => [
              styles.sendButton,
              (!draft.trim() || sending) && styles.sendDisabled,
              pressed && styles.pressed,
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color={theme.colors.onBrand} />
            ) : (
              <Send size={17} color={theme.colors.onBrand} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <BottomSheetModal
        ref={sheetRef}
        snapPoints={['55%', '92%']}
        index={0}
        enablePanDownToClose={false}
        onDismiss={() => {
          if (activeRequest) sheetRef.current?.present()
        }}
        backdropComponent={renderBackdrop}
        backgroundStyle={{ backgroundColor: theme.colors.surface }}
        handleIndicatorStyle={{ backgroundColor: theme.colors.borderStrong }}
        keyboardBehavior="interactive"
        android_keyboardInputMode="adjustResize"
      >
        {activeRequest ? (
          <UiRequestContent key={activeRequest.id} request={activeRequest} client={client} />
        ) : null}
      </BottomSheetModal>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create((theme) => ({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.canvas,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: theme.radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.typography.heading,
    fontWeight: '700',
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  connection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  connectionText: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
  },
  stopButton: {
    width: 36,
    height: 36,
    borderRadius: theme.radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.dangerSoft,
  },
  stopButtonPlaceholder: {
    width: 36,
  },
  cwd: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    fontFamily: 'monospace',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: 4,
  },
  messages: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.xl,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.danger,
    backgroundColor: theme.colors.dangerSoft,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  noticeText: {
    flex: 1,
    color: theme.colors.text,
    fontSize: theme.typography.label,
  },
  streamError: {
    color: theme.colors.danger,
    fontSize: theme.typography.caption,
    marginBottom: theme.spacing.sm,
  },
  emptyState: {
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.xxl,
    paddingHorizontal: theme.spacing.lg,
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
  sendError: {
    color: theme.colors.danger,
    fontSize: theme.typography.caption,
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xs,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.canvas,
  },
  input: {
    flex: 1,
    maxHeight: 132,
    minHeight: 42,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radii.lg,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    paddingHorizontal: theme.spacing.md,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: theme.typography.body,
    lineHeight: 21,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: theme.radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.brand,
  },
  sendDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.72,
  },
}))
