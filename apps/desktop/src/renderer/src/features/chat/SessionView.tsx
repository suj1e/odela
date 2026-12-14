import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, MessageCircleDashed } from 'lucide-react'
import type {
  PromptImage,
  WorkspaceEvent,
  WorkspaceSession,
  WorkspaceSnapshot,
  WorkspaceUiAnswer,
  WorkspaceUiRequest
} from '@shared/protocol'
import { Message, MessageContent, MessageGroup } from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerItem,
  MessageScrollerProvider
} from '@/components/ui/message-scroller'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@/components/ui/empty'
import { UiRequestCard } from './UiRequestCard'
import { HostUiBlocks } from './HostUiBlocks'
import { HostUiComposer } from './HostUiComposer'
import { RetryBar } from './RetryBar'
import { useHostUi } from './useHostUi'
import { CommandOutputs } from './CommandOutput'
import { SessionShellHistory } from './SessionShellHistory'
import { useSessionShell } from './useSessionShell'
import { MessageBody } from './MessageBody'
import { ComposerQueueShelf } from './ComposerQueueShelf'
import { TodoCard } from './TodoCard'
import { todoPhasesFromTool } from './TodoQueue'
import { ChatComposer, type ChatComposerHandle } from './ChatComposer'
import { ChatDropSurface } from './ChatDropSurface'
import { summarizeUsage } from './context/context-usage'
import { UserMessageRail } from './UserMessageRail'
import { ChatViewport } from './ChatViewport'
import { ReasoningShortcut } from './ReasoningShortcut'
import { SessionLoading } from './SessionLoading'
import { SessionEmptyBackdrop } from './SessionEmptyBackdrop'
import { cleanSessionError } from './session-error'
import { ChatActivityItem } from './ChatActivity'
import { chatActivityPhase } from './activity-phase'
import { useActivityPresence } from './useActivityPresence'
import { CompactionNotice } from './CompactionNotice'
import { buildTimelineForMessages } from './timeline'
import { useCompactionEntries } from './useCompactionEntries'
import { useSessionRefresh } from './useSessionRefresh'
import {
  applyEvent,
  displayMessages,
  emptyChatState,
  fromSnapshot,
  promptHistoryFromMessages,
  type ChatState,
} from './session-state'
import { answerCopyTarget, isGroupRunning } from './answer-actions'
import { scrollToLatest } from './scroll-to-latest'
export function SessionView({
  session,
  onSnapshot,
  onOpenFile,
  onHostTitleChange
}: {
  session: WorkspaceSession
  onSnapshot?: (snapshot: WorkspaceSnapshot) => void
  onOpenFile?: (path: string) => void
  onHostTitleChange?: (title: string | undefined) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [state, setState] = useState<ChatState>(emptyChatState)
  const [loading, setLoading] = useState(true)
  const [awaitingReply, setAwaitingReply] = useState(false)
  const historicalCompactions = useCompactionEntries(session.id)
  const awaitingAssistantIds = useRef<Set<string>>(new Set())
  const composerRef = useRef<ChatComposerHandle>(null)
  const hostUi = useHostUi(session.id, composerRef, state.snapshot?.hostUi, state.snapshot?.seq ?? -1, onHostTitleChange)
  const previousRunning = useRef(false)
  const lastEscapeAt = useRef(0)
  useSessionRefresh(session.id, state.snapshot, onSnapshot, (next) => setState(fromSnapshot(next)))
  useEffect(() => {
    let cancelled = false
    let ready = false
    const buffered: WorkspaceEvent[] = []

    setState(emptyChatState)
    setLoading(true)

    const unsubscribe = window.odela.core.onEvent((event) => {
      if (event.sessionId !== session.id) return
      if (!ready) {
        buffered.push(event)
        return
      }
      setState((current) => applyEvent(current, event))
    })

    void window.odela.core
      .openSession(session)
      .then((snapshot) => {
        if (cancelled) return
        onSnapshot?.(snapshot)
        let next = fromSnapshot(snapshot)
        for (const event of buffered) {
          if (event.seq > snapshot.seq) next = applyEvent(next, event)
        }
        ready = true
        setState(next)
        setLoading(false)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const message = error instanceof Error ? cleanSessionError(error.message) : t('chat.errors.sessionUnavailable')
        setState((current) => ({ ...current, error: message }))
        setLoading(false)
      })

    return () => {
      cancelled = true
      ready = false
      unsubscribe()
    }
  }, [session.id])

  const { shellRun, runShell, stopShell } = useSessionShell(session.id)

  const messages = displayMessages(state)
  const userMessages = messages.filter((item) => item.message.role === 'user')
  const activeAssistant = [...messages]
    .reverse()
    .find((item) => item.message.role === 'assistant')
  const hasActiveText = Object.values(state.streaming).some(
    (stream) => stream.activePart === 'text'
  )
  const hasActiveThinking = Object.values(state.streaming).some(
    (stream) => stream.activePart === 'thinking'
  )
  const hasRunningTool = Object.values(state.tools).some((tool) => tool.status === 'running')
  const activityPhase = chatActivityPhase({
    running: state.running,
    error: Boolean(state.error),
    awaitingReply,
    uiRequestCount: state.uiRequests.length,
    hasAssistantMessage: Boolean(activeAssistant),
    hasActiveText,
    hasActiveThinking,
    hasRunningTool
  })
  const { presence: activityPresence, placement: activityPlacement } = useActivityPresence(activityPhase)
  const promptHistory = promptHistoryFromMessages(userMessages)

  const streamKey = Object.values(state.streaming)
    .map((stream) => `${stream.text.length}:${stream.thinking.length}`)
    .join('|')
  useEffect(() => {
    if (!loading) scrollToLatest()
  }, [loading, messages.length, streamKey])

  useEffect(() => {
    const wasRunning = previousRunning.current
    previousRunning.current = state.running
    if (!wasRunning || state.running || loading) return
    if (state.error) return

    const lastAssistant = [...messages]
      .reverse()
      .find((item) => item.message.role === 'assistant')
    if (!lastAssistant) return

    const messageId = `assistant-message-${lastAssistant.message.id}`
    const frame = requestAnimationFrame(() => {
      const viewport = document.querySelector<HTMLElement>(
        '[data-slot="message-scroller-viewport"]'
      )
      const message = document.getElementById(messageId)
      if (!viewport || !message) return
      const viewportRect = viewport.getBoundingClientRect()
      const messageRect = message.getBoundingClientRect()
      if (messageRect.top >= viewportRect.top) return
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      viewport.scrollTo({
        top: Math.max(0, viewport.scrollTop + messageRect.top - viewportRect.top - 24),
        behavior: reduced ? 'auto' : 'smooth'
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [loading, messages, state.error, state.running])

  useEffect(() => {
    if (!awaitingReply) return
    if (state.error) {
      setAwaitingReply(false)
      return
    }
    const hasNewAssistant = messages.some(
      (item) =>
        item.message.role === 'assistant' && !awaitingAssistantIds.current.has(item.message.id)
    )
    if (hasNewAssistant || hasActiveText || hasActiveThinking) setAwaitingReply(false)
  }, [awaitingReply, messages, state.error, hasActiveText, hasActiveThinking])

  useEffect(() => {
    if (awaitingReply) scrollToLatest()
  }, [awaitingReply])
  const { groups: messageGroups, timeline } = buildTimelineForMessages(
    messages,
    historicalCompactions
  )
  const activeRequest = state.uiRequests[0] ?? null

  useEffect(() => {
    if (activeRequest) scrollToLatest()
  }, [activeRequest?.id])

  const currentModel = state.snapshot?.state?.model ?? state.snapshot?.session.model
  const currentThinking = state.snapshot?.state?.thinkingLevel
  const contextUsage = state.snapshot?.state?.contextUsage
  const capabilities = state.snapshot?.capabilities
  const hasTodoQueue = Object.values(state.tools).some((tool) =>
    Boolean(todoPhasesFromTool(tool)?.length)
  )
  const { latest: latestUsage, totals: usageTotals } = summarizeUsage(state.messages)
  async function send(
    text: string,
    images: PromptImage[],
    streamingBehavior?: 'steer' | 'followUp'
  ): Promise<void> {
    if (!text && images.length === 0) return
    awaitingAssistantIds.current = new Set(
      messages
        .filter((item) => item.message.role === 'assistant')
        .map((item) => item.message.id)
    )
    setAwaitingReply(true)
    try {
      await window.odela.core.prompt(
        session.id,
        text,
        images.length ? images : undefined,
        streamingBehavior
      )
      scrollToLatest()
    } catch (error) {
      setAwaitingReply(false)
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : t('chat.errors.promptFailed')
      }))
    }
  }

  async function stop(): Promise<void> {
    try {
      await window.odela.core.abort(session.id, state.activeTurnId)
      if (capabilities?.queueClear && (state.queue.steering.length || state.queue.followUp.length)) {
        await window.odela.core.queueClear(session.id)
      }
    } catch (error) {
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : t('chat.errors.abortFailed')
      }))
    }
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !state.running || event.defaultPrevented) {
        if (event.key === 'Escape') lastEscapeAt.current = 0
        return
      }
      const now = Date.now()
      if (now - lastEscapeAt.current > 450) {
        lastEscapeAt.current = now
        return
      }
      lastEscapeAt.current = 0
      event.preventDefault()
      void stop()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [state.running, state.activeTurnId, state.queue.steering, state.queue.followUp, capabilities?.queueClear])

  async function answer(request: WorkspaceUiRequest, value: WorkspaceUiAnswer): Promise<void> {
    try {
      await window.odela.core.respondUi(session.id, request.id, 'submit', value)
    } catch (error) {
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : t('chat.errors.answerFailed')
      }))
    }
  }

  async function cancel(request: WorkspaceUiRequest): Promise<void> {
    try {
      await window.odela.core.respondUi(session.id, request.id, 'cancel')
    } catch (error) {
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : t('chat.errors.cancelFailed')
      }))
    }
  }

  async function queueAction(action: 'remove' | 'promote' | 'clear', queue?: 'steering' | 'followUp', message?: string): Promise<void> {
    try {
      if (action === 'clear') await window.odela.core.queueClear(session.id)
      else if (action === 'promote' && message) await window.odela.core.queuePromote(session.id, message)
      else if (queue && message) await window.odela.core.queueRemove(session.id, queue, message)
    } catch (error) {
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : t('chat.errors.queueFailed')
      }))
    }
  }

  return (
    <ChatDropSurface
      sessionTitle={session.title || session.cwd}
      cwd={session.cwd}
      onFiles={(files) => void composerRef.current?.addFiles(files)}
    >
      {messages.length === 0 && !loading && !state.error ? <SessionEmptyBackdrop /> : null}

      {loading ? (
        <SessionLoading />
      ) : (
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="h-auto flex-1">
            <ChatViewport ariaBusy={state.running}>
              {messages.length === 0 ? (
                <MessageScrollerItem messageId="empty">
                  <Empty className="h-full border-0">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <MessageCircleDashed />
                      </EmptyMedia>
                      <EmptyTitle>{t('chat.session.emptyTitle')}</EmptyTitle>
                      <EmptyDescription>
                        {t('chat.session.emptyDescription')}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </MessageScrollerItem>
              ) : null}
              {timeline.map((item) => {
                if (item.kind === 'compaction') {
                  return (
                    <MessageScrollerItem
                      key={`compaction-${item.entry.id}`}
                      messageId={`compaction-${item.entry.id}`}
                    >
                      <CompactionNotice
                        phase="ended"
                        compaction={item.entry.compaction!}
                        timestamp={item.entry.timestamp}
                      />
                    </MessageScrollerItem>
                  )
                }
                const { group } = item
                const lastTextMessageId = answerCopyTarget(group)
                const groupRunning = isGroupRunning(
                  group,
                  messageGroups,
                  state.running,
                  state.activeTurnId
                )
                return (
                  <MessageScrollerItem key={group.id} messageId={group.id}>
                    <MessageGroup className="w-full">
                      {group.items.map(
                        ({ message, streaming, streamingText, streamingThinking, thinkingDuration }) => (
                          <Message
                            key={message.id}
                            align={message.role === 'user' ? 'end' : 'start'}
                            id={
                              message.role === 'user'
                                ? `user-message-${message.id}`
                                : `assistant-message-${message.id}`
                            }
                          >
                            <MessageContent>
                              <MessageBody
                                message={message}
                                tools={state.tools}
                                running={state.running && streaming}
                                streamingText={Boolean(state.running && !state.error && streamingText)}
                                streamingThinking={Boolean(
                                  state.running && !state.error && streamingThinking
                                )}
                                showActions={!groupRunning && message.id === lastTextMessageId}
                                activityState={message.id === activeAssistant?.message.id && activityPlacement === 'between-steps' ? activityPresence : undefined}
                                thinkingDuration={thinkingDuration}
                                sessionId={session.id}
                                fileRoot={session.cwd} onOpenFile={onOpenFile}
                              />
                            </MessageContent>
                          </Message>
                        )
                      )}
                    </MessageGroup>
                  </MessageScrollerItem>
                )
              })}
              {state.liveCompaction ? (
                <MessageScrollerItem messageId={`live-compaction-${state.liveCompaction.seq}`}>
                  <CompactionNotice
                    phase={state.liveCompaction.phase}
                    compaction={state.liveCompaction.compaction}
                    retry={state.compactionRetry}
                  />
                </MessageScrollerItem>
              ) : null}
              {activeRequest ? (
                <MessageScrollerItem messageId={`ui-request-${activeRequest.id}`}>
                  <UiRequestCard
                    request={activeRequest}
                    total={state.uiRequests.length}
                    index={0}
                    onAnswer={(value) => void answer(activeRequest, value)}
                    onCancel={() => void cancel(activeRequest)}
                  />
                </MessageScrollerItem>
              ) : null}
              <SessionShellHistory shells={state.shells} activeId={shellRun?.id} activeRun={shellRun} onStop={() => void stopShell()} onOpenFile={onOpenFile} />
              <MessageScrollerItem messageId="command-outputs">
                <CommandOutputs outputs={state.commandOutputs} />
              </MessageScrollerItem>
              {state.snapshot?.state?.todoPhases?.length && !hasTodoQueue ? (
                <MessageScrollerItem messageId="todo-plan">
                  <TodoCard phases={state.snapshot.state.todoPhases} />
                </MessageScrollerItem>
              ) : null}
              {activityPlacement === 'pending-reply' && activityPresence !== 'hidden' ? (
                <ChatActivityItem state={activityPresence} />
              ) : null}
            </ChatViewport>
            <MessageScrollerButton aria-label={t('chat.session.scrollToEnd')}>
              <ArrowDown className="size-4" />
              <span className="sr-only">{t('chat.session.scrollToEnd')}</span>
            </MessageScrollerButton>
            <UserMessageRail messages={userMessages} />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      <ReasoningShortcut sessionId={session.id} capabilities={capabilities} />
      <HostUiComposer controller={hostUi} />
      <RetryBar sessionId={session.id} retry={state.retry} />
      <ChatComposer
        ref={composerRef}
        sessionId={session.id}
        running={state.running}
        loading={loading}
        blocked={Boolean(activeRequest)}
        commands={state.commands}
        history={promptHistory}
        contextUsage={contextUsage}
        breakdown={latestUsage}
        usageTotals={usageTotals}
        model={currentModel}
        thinking={currentThinking}
        canSteer={capabilities?.steer ?? true}
        canFollowUp={capabilities?.followUp ?? true}
        canPredict={capabilities?.wordPrediction ?? false}
        onCompact={(instructions) => window.odela.core.compact(session.id, instructions)}
        queueShelf={
          state.queue.steering.length + state.queue.followUp.length > 0 ? (
            <ComposerQueueShelf
              steering={state.queue.steering}
              followUp={state.queue.followUp}
              canRemove={capabilities?.queueRemove ?? true}
              canPromote={capabilities?.queuePromote ?? true}
              canClear={capabilities?.queueClear ?? true}
              onRemove={(queue, message) => void queueAction('remove', queue, message)}
              onPromote={(message) => void queueAction('promote', undefined, message)}
              onClear={() => void queueAction('clear')}
            />
          ) : null
        }
        onSend={send}
        onStop={stop}
        onShell={runShell}
        canShell={capabilities?.shell ?? false}
      />
      <HostUiBlocks state={hostUi} placement="belowEditor" />
    </ChatDropSurface>
  )
}

