import { useCallback, useEffect, useMemo, useState } from 'react'
import { Keyboard, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { ArrowLeft, MessageSquare, Sparkles, Square, Wifi, WifiOff, X } from 'lucide-react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import type { ListRenderItem } from '@shopify/flash-list'

import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  PromptInput,
  PromptInputBody,
  PromptInputSubmit,
  PromptInputTextarea,
  type ChatUIMessage,
} from '@/components/ui/chat-ai'
import { Pressable } from '@/components/ui/pressable'
import { Spinner } from '@/components/ui/spinner'
import { Text } from '@/components/ui/text'
import { Button, ButtonText } from '@/components/ui/button'
import { LiveToolList, MessageRow } from '@/components/message-row'
import { StatusPill } from '@/components/status-pill'
import { UiRequestSheet } from '@/components/ui-request-sheet'
import { HostUiBlocks } from '@/components/host-ui-blocks'
import { Toast, ToastTitle, useToast } from '@/components/ui/toast'
import { useChatTokens } from '@/components/chat-tokens'
import { useSessionStream } from '@/hooks/use-session-stream'
import { useWorkspaceClient } from '@/hooks/use-workspace-client'
import { useChatStore, type ConnectionStatus } from '@/store/chat-store'
import { usePairStore } from '@/store/pair-store'
import { errorMessage } from '@/workspace/client'
import { draftToChatMessage, toChatMessages } from '@/workspace/message-adapter'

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
  const insets = useSafeAreaInsets()
  const client = useWorkspaceClient()
  const pair = usePairStore((state) => state.pair)
  const { foreground, mutedForeground, destructive, success } = useChatTokens()

  const session = useChatStore((state) => state.session)
  const messages = useChatStore((state) => state.messages)
  const tools = useChatStore((state) => state.tools)
  const streaming = useChatStore((state) => state.streaming)
  const activeTurnId = useChatStore((state) => state.activeTurnId)
  const uiRequests = useChatStore((state) => state.uiRequests)
  const hostUi = useChatStore((state) => state.hostUi)
  const hostNotice = useChatStore((state) => state.hostNotice)
  const hostEditorText = useChatStore((state) => state.hostEditorText)
  const setHostNotice = useChatStore((state) => state.setHostNotice)
  const clearHostEditorText = useChatStore((state) => state.clearHostEditorText)
  const connection = useChatStore((state) => state.connection)
  const streamError = useChatStore((state) => state.streamError)
  const snapshotError = useChatStore((state) => state.snapshotError)
  const notice = useChatStore((state) => state.notice)

  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [aborting, setAborting] = useState(false)
  const [editorSuggestion, setEditorSuggestion] = useState<string | null>(null)
  const [editorUndo, setEditorUndo] = useState<string | null>(null)
  const toast = useToast()

  const activeRequest = uiRequests[0] ?? null
  const activeRequestId = activeRequest?.id ?? null

  useSessionStream(sessionId)

  useEffect(() => {
    if (!sessionId) return
    useChatStore.getState().reset(sessionId)
    setDraft('')
    setSendError(null)
    setEditorSuggestion(null)
    setEditorUndo(null)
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
        client.markSeen(sessionId, snapshot.session.completionSeq).catch(() => undefined)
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
    if (activeRequestId) Keyboard.dismiss()
  }, [activeRequestId])

  useEffect(() => {
    if (!hostNotice) return
    const action =
      hostNotice.level === 'error' ? 'error' : hostNotice.level === 'warning' ? 'warning' : 'info'
    toast.show({
      placement: 'top',
      duration: 4000,
      render: ({ id }) => (
        <Toast nativeID={`host-ui-toast-${id}`} action={action} variant="outline">
          <ToastTitle>{hostNotice.message}</ToastTitle>
        </Toast>
      ),
    })
    setHostNotice(null)
  }, [hostNotice, setHostNotice, toast])

  useEffect(() => {
    if (!hostEditorText) return
    if (!draft.trim()) {
      setDraft(hostEditorText)
      setEditorSuggestion(null)
    } else {
      setEditorSuggestion(hostEditorText)
    }
    clearHostEditorText()
  }, [clearHostEditorText, draft, hostEditorText])

  const toolsById = useMemo(() => new Map(tools.map((tool) => [tool.id, tool])), [tools])

  const settledRows = useMemo(() => toChatMessages(messages, toolsById), [messages, toolsById])
  const draftRows = useMemo(() => Object.values(streaming).map(draftToChatMessage), [streaming])
  const rows = useMemo(() => [...settledRows, ...draftRows], [settledRows, draftRows])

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
  const title = hostUi.title?.trim() || session?.title?.trim() || (session ? 'Session' : 'Loading session…')
  const loadingSession = !session && !snapshotError
  const showEmpty = Boolean(session) && rows.length === 0 && !snapshotError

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

  const renderItem = useCallback<ListRenderItem<ChatUIMessage>>(
    ({ item }) => <MessageRow message={item} />,
    [],
  )

  const listHeader = (
    <View className="gap-3 pb-2">
      {notice ? (
        <View className="flex-row items-center gap-2 rounded-xl border border-destructive bg-destructive/10 px-3 py-2.5">
          <Text selectable className="flex-1 text-sm leading-5 text-foreground">
            {notice}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss error"
            hitSlop={8}
            onPress={() => useChatStore.getState().setNotice(null)}
            className="h-8 w-8 items-center justify-center rounded-full"
          >
            <X size={16} color={destructive} />
          </Pressable>
        </View>
      ) : null}

      {streamError ? (
        <Text selectable className="text-xs leading-5 text-destructive">
          {streamError}
        </Text>
      ) : null}

      {snapshotError ? (
        <View className="gap-1 rounded-xl border border-border bg-card p-4">
          <Text className="text-[15px] font-semibold text-foreground">
            Could not load this session
          </Text>
          <Text selectable className="text-sm leading-5 text-muted-foreground">
            {snapshotError}
          </Text>
        </View>
      ) : null}

      {loadingSession ? (
        <View className="items-center gap-2 py-10">
          <Spinner color={mutedForeground} />
          <Text className="text-sm text-muted-foreground">Opening session…</Text>
        </View>
      ) : null}

      {showEmpty ? (
        <ConversationEmptyState
          icon={
            <View className="mb-1 h-12 w-12 items-center justify-center rounded-full bg-muted">
              <MessageSquare size={20} color={mutedForeground} />
            </View>
          }
          title={pair?.name ? `Connected to ${pair.name}` : 'Connected'}
          description="Send a prompt below. Tool calls, reasoning, and approvals stay in this thread."
        />
      ) : null}
    </View>
  )

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center gap-2 px-3 pb-2 pt-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to sessions"
          onPress={() => router.back()}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          className="h-11 w-11 items-center justify-center rounded-full"
        >
          <ArrowLeft size={20} color={foreground} />
        </Pressable>

        <View className="flex-1 gap-0.5">
          <View className="flex-row items-center gap-1.5">
            {hostUi.title ? <Sparkles size={13} color={foreground} /> : null}
            <Text numberOfLines={1} className="flex-1 text-[17px] font-semibold text-foreground">
              {title}
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            {session ? <StatusPill status={session.status} /> : null}
            <View className="flex-row items-center gap-1">
              {connection === 'open' ? (
                <Wifi size={11} color={success} />
              ) : (
                <WifiOff size={11} color={mutedForeground} />
              )}
              <Text className="text-[11px] text-muted-foreground">
                {connectionLabel(connection)}
              </Text>
            </View>
          </View>
        </View>

        {isBusy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abort active turn"
            accessibilityState={{ busy: aborting }}
            onPress={() => void abort()}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            className="h-11 w-11 items-center justify-center rounded-full bg-destructive/10"
          >
            {aborting ? (
              <Spinner size="small" color={destructive} />
            ) : (
              <Square size={15} color={destructive} fill={destructive} />
            )}
          </Pressable>
        ) : (
          <View className="h-11 w-11" />
        )}
      </View>

      {session?.cwd ? (
        <Text numberOfLines={1} className="px-4 pb-2 font-mono text-[11px] text-muted-foreground">
          {session.cwd}
        </Text>
      ) : null}

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Conversation className="flex-1">
          <ConversationContent
            messages={rows}
            renderItem={renderItem}
            style={{ flex: 1 }}
            ListHeaderComponent={listHeader}
            ListFooterComponent={extraTools.length ? <LiveToolList tools={extraTools} /> : null}
            contentContainerStyle={{ paddingBottom: 12 }}
          />
        </Conversation>

        {sendError ? (
          <View className="px-4 pb-1">
            <Text selectable className="text-xs leading-5 text-destructive">
              {sendError}
            </Text>
          </View>
        ) : null}

        <HostUiBlocks hostUi={hostUi} placement="aboveEditor" />
        {editorSuggestion ? (
          <View className="mx-3 mb-1 rounded-xl border border-primary/25 bg-primary/5 p-3">
            <Text className="text-[11px] font-medium text-foreground">
              Extension wants to fill the composer
            </Text>
            <Text className="mt-0.5 text-[10px] leading-4 text-muted-foreground">
              Your current draft will not be replaced until you confirm.
            </Text>
            <Text selectable className="mt-2 rounded-md border border-border bg-background p-2 font-mono text-[11px] text-foreground">
              {editorSuggestion}
            </Text>
            <View className="mt-2 flex-row justify-end gap-2">
              <Button variant="ghost" size="sm" onPress={() => setEditorSuggestion(null)}>
                <ButtonText>Dismiss</ButtonText>
              </Button>
              <Button
                size="sm"
                onPress={() => {
                  const previous = draft
                  setDraft(editorSuggestion)
                  setEditorUndo(previous)
                  setEditorSuggestion(null)
                }}
              >
                <ButtonText>Replace draft</ButtonText>
              </Button>
            </View>
          </View>
        ) : editorUndo !== null ? (
          <View className="mx-3 mb-1 flex-row items-center gap-2 rounded-lg border border-border/60 bg-surface/50 px-3 py-1.5">
            <Text className="flex-1 text-[10px] text-muted-foreground">
              Composer updated by the extension.
            </Text>
            <Button
              variant="link"
              size="sm"
              onPress={() => {
                setDraft(editorUndo)
                setEditorUndo(null)
              }}
            >
              <ButtonText>Undo</ButtonText>
            </Button>
          </View>
        ) : null}
        <View
          className="px-3 pt-1"
          style={{ paddingBottom: Math.max(insets.bottom, 8) }}
        >
          <PromptInput
            value={draft}
            onChangeText={setDraft}
            onSubmit={() => void send()}
            disabled={!client}
            busy={sending}
            placeholder="Ask odela…"
          >
            <PromptInputBody>
              <PromptInputTextarea editable={Boolean(client)} />
              <PromptInputSubmit accessibilityLabel="Send prompt" />
            </PromptInputBody>
          </PromptInput>
        </View>
        <View style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
          <HostUiBlocks hostUi={hostUi} placement="belowEditor" />
        </View>
      </KeyboardAvoidingView>

      <UiRequestSheet request={activeRequest} total={uiRequests.length} client={client} />
    </View>
  )
}
