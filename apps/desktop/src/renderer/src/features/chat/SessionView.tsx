import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Loader2, Paperclip, Square, Wrench } from 'lucide-react'
import type {
  WorkspaceEvent,
  WorkspaceMessage,
  WorkspaceSession,
  WorkspaceTool,
  WorkspaceUiAnswer,
  WorkspaceUiRequest
} from '@shared/protocol'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea
} from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Message, MessageContent } from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport
} from '@/components/ui/message-scroller'
import { Skeleton } from '@/components/ui/skeleton'
import { UiRequestDialog } from './UiRequestDialog'
import {
  applyEvent,
  displayMessages,
  emptyChatState,
  fromSnapshot,
  type ChatState
} from './session-state'

export function SessionView({ session }: { session: WorkspaceSession }): React.JSX.Element {
  const [state, setState] = useState<ChatState>(emptyChatState)
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [slashIndex, setSlashIndex] = useState(0)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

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
  const request = state.uiRequests[0]
  const slashQuery =
    draft.startsWith('/') && !draft.includes(' ') ? draft.slice(1).toLowerCase() : null
  const slashCommands =
    slashQuery === null
      ? []
      : state.commands
          .filter((command) => command.name.toLowerCase().includes(slashQuery))
          .slice(0, 8)

  function chooseCommand(name: string): void {
    setDraft(`/${name} `)
    setSlashIndex(0)
    textareaRef.current?.focus()
  }

  async function send(): Promise<void> {
    const text = draft.trim()
    if (!text || sending || loading) return
    setSending(true)
    setDraft('')
    try {
      await window.odela.core.prompt(session.id, text)
    } catch (error) {
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : 'prompt failed'
      }))
    } finally {
      setSending(false)
    }
  }

  async function stop(): Promise<void> {
    try {
      await window.odela.core.abort(session.id, state.activeTurnId)
    } catch (error) {
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : 'abort failed'
      }))
    }
  }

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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {state.error ? (
        <div className="mx-8 mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {state.error}
        </div>
      ) : null}

      {state.snapshot?.state ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-8 py-2 text-[11px] text-muted-foreground">
          {state.snapshot.state.model ? <span>{state.snapshot.state.model}</span> : null}
          {state.snapshot.state.thinkingLevel ? (
            <span>thinking: {state.snapshot.state.thinkingLevel}</span>
          ) : null}
          {state.snapshot.state.contextUsage ? (
            <span>
              context: {Math.round(state.snapshot.state.contextUsage.percent)}%
            </span>
          ) : null}
          {state.snapshot.state.todoPhases?.length ? (
            <span>todos: {state.snapshot.state.todoPhases.length}</span>
          ) : null}
          {state.snapshot.state.queuedMessages ? (
            <span>
              queued: {Object.values(state.snapshot.state.queuedMessages).flat().length}
            </span>
          ) : null}
        </div>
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
              <MessageScrollerContent className="px-8 py-8">
                {messages.length === 0 ? (
                  <p className="text-sm text-muted-foreground">这个会话还没有消息。</p>
                ) : null}
                {messages.map(({ message, streaming }) => (
                  <MessageScrollerItem key={message.id} messageId={message.id}>
                    <Message align={message.role === 'user' ? 'end' : 'start'}>
                      <MessageContent>
                        {message.role !== 'user' ? (
                          <div className="mb-1 flex items-center gap-2 px-3 text-xs font-medium text-muted-foreground">
                            <span>odela</span>
                            {streaming ? <Loader2 className="size-3 animate-spin" /> : null}
                          </div>
                        ) : null}
                        <MessageBody message={message} tools={state.tools} />
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ))}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      <div className="shrink-0 px-8 pb-6">
        {slashCommands.length ? (
          <div className="mb-2 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-lg">
            {slashCommands.map((command, index) => (
              <button
                key={command.name}
                type="button"
                className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted data-[active=true]:bg-muted"
                data-active={index === slashIndex}
                onMouseEnter={() => setSlashIndex(index)}
                onClick={() => chooseCommand(command.name)}
              >
                <span className="font-mono text-foreground">/{command.name}</span>
                <span className="min-w-0 truncate text-muted-foreground">
                  {command.description || command.inputHint || ''}
                </span>
              </button>
            ))}
          </div>
        ) : null}
        <InputGroup className="min-h-24 items-end rounded-xl bg-card p-2">
          <InputGroupTextarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              setSlashIndex(0)
            }}
            placeholder="给 agent 发消息…"
            className="min-h-16 text-sm"
            onKeyDown={(event) => {
              if (slashCommands.length) {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setSlashIndex((index) => (index + 1) % slashCommands.length)
                  return
                }
                if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  setSlashIndex(
                    (index) => (index - 1 + slashCommands.length) % slashCommands.length
                  )
                  return
                }
                if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
                  event.preventDefault()
                  chooseCommand(slashCommands[slashIndex]?.name ?? '')
                  return
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setDraft('')
                  return
                }
              }
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void send()
              }
            }}
          />
          <InputGroupAddon align="block-end" className="gap-1">
            <InputGroupButton size="icon-sm" aria-label="附件">
              <Paperclip className="size-4" />
            </InputGroupButton>
            <InputGroupButton size="sm" className="ml-auto gap-1.5">
              <span className="text-xs text-muted-foreground">OMP</span>
              <Kbd>⌘↵</Kbd>
            </InputGroupButton>
            {state.running ? (
              <InputGroupButton size="icon-sm" aria-label="停止" onClick={() => void stop()}>
                <Square className="size-3.5 fill-current" />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                size="icon-sm"
                aria-label="发送"
                disabled={!draft.trim() || sending || loading}
                onClick={() => void send()}
              >
                <ArrowUp className="size-4" />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
      </div>

      {request ? (
        <UiRequestDialog
          request={request}
          onAnswer={(value) => void answer(request, value)}
          onCancel={() => void cancel(request)}
        />
      ) : null}
    </div>
  )
}

function MessageBody({
  message,
  tools
}: {
  message: WorkspaceMessage
  tools: Record<string, WorkspaceTool>
}): React.JSX.Element {
  const user = message.role === 'user'
  const parts = message.parts ?? []

  return (
    <>
      {parts.map((part) => {
        if (part.type === 'tool') {
          const tool = part.toolCallId ? tools[part.toolCallId] : undefined
          return tool ? <ToolCard key={part.id} tool={tool} /> : null
        }
        if (part.type === 'thinking') {
          return (
            <div
              key={part.id}
              className="mb-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground italic"
            >
              {part.text}
            </div>
          )
        }
        return (
          <Bubble key={part.id} variant={user ? 'muted' : 'ghost'} align={user ? 'end' : 'start'}>
            <BubbleContent className="whitespace-pre-wrap">{part.text}</BubbleContent>
          </Bubble>
        )
      })}
    </>
  )
}

function ToolCard({ tool }: { tool: WorkspaceTool }): React.JSX.Element {
  const diff = toolDiff(tool)
  const media = toolMedia(tool)

  return (
    <div className="my-1 w-full max-w-2xl rounded-lg border border-border bg-card/60 p-2.5 text-xs">
      <div className="flex items-center gap-2">
        <Wrench className="size-3.5 text-muted-foreground" />
        <span className="font-medium">{tool.name}</span>
        <Badge variant={tool.status === 'failed' ? 'destructive' : 'secondary'} className="ml-auto">
          {tool.status}
        </Badge>
      </div>
      {tool.intent ? <p className="mt-1 text-muted-foreground">{tool.intent}</p> : null}
      {tool.input ? (
        <pre className="mt-2 max-h-32 overflow-auto rounded bg-muted/40 p-2 text-[11px] text-muted-foreground">
          {preview(tool.input)}
        </pre>
      ) : null}
      {diff ? (
        <pre className="mt-2 max-h-48 overflow-auto rounded bg-muted/40 p-2 text-[11px] text-muted-foreground">
          {diff}
        </pre>
      ) : null}
      {media ? (
        <img
          src={media}
          alt=""
          className="mt-2 max-h-64 rounded border border-border object-contain"
          referrerPolicy="no-referrer"
        />
      ) : null}
    </div>
  )
}

function toolDiff(tool: WorkspaceTool): string | null {
  const result = tool.result
  if (!result || typeof result !== 'object') return null
  for (const key of ['diff', 'patch', 'unifiedDiff']) {
    const value = result[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  return null
}

function toolMedia(tool: WorkspaceTool): string | null {
  const result = tool.result
  if (!result || typeof result !== 'object') return null
  const url = result.url
  if (typeof url === 'string' && /^https?:\/\//.test(url)) return url
  return null
}

function preview(value: unknown): string {
  const text = JSON.stringify(value, null, 2)
  return text.length > 1200 ? `${text.slice(0, 1200)}\n…` : text
}
