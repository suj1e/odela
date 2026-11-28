import { useEffect, useRef, useState } from 'react'
import { MessageCircleDashed } from 'lucide-react'
import type {
  PromptImage,
  WorkspaceEvent,
  WorkspaceSession,
  WorkspaceSnapshot,
  WorkspaceUiAnswer,
  WorkspaceUiRequest
} from '@shared/protocol'
import { Message, MessageContent, MessageGroup } from '@/components/ui/message'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport
} from '@/components/ui/message-scroller'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@/components/ui/empty'
import { ApprovalItem } from './ApprovalItem'
import { UiRequestDialog } from './UiRequestDialog'
import { CommandOutputs } from './CommandOutput'
import { MessageBody } from './MessageBody'
import { QueueBar } from './QueueBar'
import { TodoCard } from './TodoCard'
import { todoPhasesFromTool } from './TodoQueue'
import { ChatComposer } from './ChatComposer'
import { UserMessageRail } from './UserMessageRail'
import {
  applyEvent,
  displayMessages,
  emptyChatState,
  fromSnapshot,
  type ChatState
} from './session-state'

export type SessionAction = 'info' | 'history' | 'compact' | 'goal' | 'recap'

export function SessionView({
  session,
  onApproval,
  onSessionAction,
  onSnapshot
}: {
  session: WorkspaceSession
  onApproval?: (mode: string) => void
  onSessionAction?: (action: SessionAction) => void
  onSnapshot?: (snapshot: WorkspaceSnapshot) => void
}): React.JSX.Element {
  const [state, setState] = useState<ChatState>(emptyChatState)
  const [editRequest, setEditRequest] = useState<{ text: string; token: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const lastEscapeAt = useRef(0)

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
        const message = error instanceof Error ? error.message : 'session unavailable'
        setState((current) => ({ ...current, error: message }))
        setLoading(false)
      })

    return () => {
      cancelled = true
      ready = false
      unsubscribe()
    }
  }, [session.id])

  const messages = displayMessages(state)
  const userMessages = messages.filter((item) => item.message.role === 'user')
  const streamKey = Object.values(state.streaming)
    .map((stream) => `${stream.text.length}:${stream.thinking.length}`)
    .join('|')

  function scrollToLatest(): void {
    const viewport = document.querySelector<HTMLElement>('[data-slot="message-scroller-viewport"]')
    if (!viewport) return
    requestAnimationFrame(() => {
      viewport.scrollTop = viewport.scrollHeight
    })
  }

  useEffect(() => {
    if (!loading) scrollToLatest()
  }, [loading, messages.length, streamKey])
  const messageGroups: { id: string; role: string; items: typeof messages }[] = []
  for (const item of messages) {
    const last = messageGroups[messageGroups.length - 1]
    if (last && last.role === item.message.role) last.items.push(item)
    else messageGroups.push({ id: item.message.id, role: item.message.role, items: [item] })
  }
  const approval = state.uiRequests.find((item) => item.kind === 'approval') ?? null
  const dialogRequest = state.uiRequests.find((item) => item.kind !== 'approval') ?? null
  const currentModel = state.snapshot?.state?.model ?? state.snapshot?.session.model
  const currentThinking = state.snapshot?.state?.thinkingLevel
  const contextUsage = state.snapshot?.state?.contextUsage
  const capabilities = state.snapshot?.capabilities
  const hasTodoQueue = Object.values(state.tools).some((tool) =>
    Boolean(todoPhasesFromTool(tool)?.length)
  )
  const latestUsage = [...state.messages]
    .reverse()
    .find((message) => message.role === 'assistant' && message.usage)?.usage
  async function send(
    text: string,
    images: PromptImage[],
    streamingBehavior?: 'steer' | 'followUp'
  ): Promise<void> {
    if (!text && images.length === 0) return
    try {
      await window.odela.core.prompt(
        session.id,
        text,
        images.length ? images : undefined,
        streamingBehavior
      )
      scrollToLatest()
    } catch (error) {
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : 'prompt failed'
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
        error: error instanceof Error ? error.message : 'abort failed'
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
        error: error instanceof Error ? error.message : 'answer failed'
      }))
    }
  }

  async function cancel(request: WorkspaceUiRequest): Promise<void> {
    try {
      await window.odela.core.respondUi(session.id, request.id, 'cancel')
    } catch (error) {
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : 'cancel failed'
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
        error: error instanceof Error ? error.message : 'queue update failed'
      }))
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {state.error ? (
        <Alert variant="destructive" className="mx-8 mt-4">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      {loading ? (
        <div className="mx-8 mt-6 grid gap-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-24 w-full max-w-2xl" />
        </div>
      ) : (
        <MessageScrollerProvider autoScroll>
          <MessageScroller>
            <MessageScrollerViewport>
              <MessageScrollerContent
                aria-busy={state.running}
                className={userMessages.length >= 2 ? 'py-8 pr-12 pl-8' : 'px-8 py-8'}
              >
                {messages.length === 0 ? (
                  <MessageScrollerItem messageId="empty">
                    <Empty className="h-full border-0">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <MessageCircleDashed />
                        </EmptyMedia>
                        <EmptyTitle>这个会话还没有消息</EmptyTitle>
                        <EmptyDescription>
                          输入任务开始对话；agent 可以读代码、运行命令并修改文件。
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </MessageScrollerItem>
                ) : null}
                {messageGroups.map((group) => (
                  <MessageScrollerItem
                    key={group.id}
                    messageId={group.id}
                    scrollAnchor={group.role === 'user'}
                  >
                    <MessageGroup className="w-full">
                      {group.items.map(({ message, streaming, thinkingDuration }) => (
                        <Message
                          key={message.id}
                          align={message.role === 'user' ? 'end' : 'start'}
                          id={message.role === 'user' ? `user-message-${message.id}` : undefined}
                        >
                          <MessageContent>
                            <MessageBody
                              message={message}
                              tools={state.tools}
                              subagents={state.subagents}
                              running={state.running && streaming}
                              thinkingDuration={thinkingDuration}
                              sessionId={session.id}
                              onEdit={(text) => setEditRequest({ text, token: Date.now() })}
                            />
                          </MessageContent>
                        </Message>
                      ))}
                    </MessageGroup>
                  </MessageScrollerItem>
                ))}
                {approval ? (
                  <MessageScrollerItem messageId={`approval-${approval.id}`}>
                    <ApprovalItem
                      request={approval}
                      onAnswer={(value) => void answer(approval, value)}
                    />
                  </MessageScrollerItem>
                ) : null}
                <MessageScrollerItem messageId="command-outputs">
                  <CommandOutputs outputs={state.commandOutputs} />
                </MessageScrollerItem>
                {state.snapshot?.state?.todoPhases?.length && !hasTodoQueue ? (
                  <MessageScrollerItem messageId="todo-plan">
                    <TodoCard phases={state.snapshot.state.todoPhases} />
                  </MessageScrollerItem>
                ) : null}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
            <UserMessageRail messages={userMessages} />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      {state.queue.steering.length + state.queue.followUp.length > 0 ? (
        <div className="flex shrink-0 px-5 pb-1">
          <QueueBar
            steering={state.queue.steering}
            followUp={state.queue.followUp}
            canRemove={capabilities?.queueRemove ?? true}
            canPromote={capabilities?.queuePromote ?? true}
            canClear={capabilities?.queueClear ?? true}
            onRemove={(queue, message) => void queueAction('remove', queue, message)}
            onPromote={(message) => void queueAction('promote', undefined, message)}
            onClear={() => void queueAction('clear')}
          />
        </div>
      ) : null}

      <ChatComposer
        sessionId={session.id}
        running={state.running}
        loading={loading}
        commands={state.commands}
        contextUsage={contextUsage}
        breakdown={latestUsage}
        model={currentModel}
        thinking={currentThinking}
        canSteer={capabilities?.steer ?? true}
        canFollowUp={capabilities?.followUp ?? true}
        canPredict={capabilities?.wordPrediction ?? false}
        approvalMode={state.snapshot?.session.approvalMode}
        onApproval={onApproval}
        onSessionAction={onSessionAction}
        editRequest={editRequest}
        onSend={send}
        onStop={stop}
      />

      {dialogRequest ? (
        <UiRequestDialog
          request={dialogRequest}
          onAnswer={(value) => void answer(dialogRequest, value)}
          onCancel={() => void cancel(dialogRequest)}
        />
      ) : null}
    </div>
  )
}

