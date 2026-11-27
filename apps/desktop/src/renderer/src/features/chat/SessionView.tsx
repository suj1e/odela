import { useEffect, useState } from 'react'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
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
        <InputGroup className="min-h-24 items-end rounded-xl bg-card p-2">
          <InputGroupTextarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="给 agent 发消息…"
            className="min-h-16 text-sm"
            onKeyDown={(event) => {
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
    </div>
  )
}

function preview(value: unknown): string {
  const text = JSON.stringify(value, null, 2)
  return text.length > 1200 ? `${text.slice(0, 1200)}\n…` : text
}

function UiRequestDialog({
  request,
  onAnswer,
  onCancel
}: {
  request: WorkspaceUiRequest
  onAnswer: (value: WorkspaceUiAnswer) => void
  onCancel: () => void
}): React.JSX.Element {
  const [value, setValue] = useState(request.defaultValue ?? '')

  return (
    <Dialog open>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{request.title}</DialogTitle>
          {request.message ? <DialogDescription>{request.message}</DialogDescription> : null}
        </DialogHeader>

        {request.method === 'confirm' ? (
          <DialogFooter>
            <Button variant="outline" onClick={() => onAnswer({ confirmed: false })}>
              拒绝
            </Button>
            <Button onClick={() => onAnswer({ confirmed: true })}>允许</Button>
          </DialogFooter>
        ) : request.method === 'select' ? (
          <div className="grid gap-1.5">
            {request.options?.map((option) => (
              <Button
                key={option.value}
                variant="outline"
                className="h-auto justify-start px-3 py-2 text-left"
                onClick={() => onAnswer({ value: option.value })}
              >
                <span className="grid gap-0.5">
                  <span>{option.label}</span>
                  {option.description ? (
                    <span className="text-xs font-normal text-muted-foreground">
                      {option.description}
                    </span>
                  ) : null}
                </span>
              </Button>
            ))}
            <Button variant="ghost" onClick={onCancel}>
              取消
            </Button>
          </div>
        ) : request.method === 'input' ? (
          <div className="grid gap-2">
            <Input
              value={value}
              type={request.secret ? 'password' : 'text'}
              onChange={(event) => setValue(event.target.value)}
              autoFocus
            />
            <DialogFooter>
              <Button variant="outline" onClick={onCancel}>
                取消
              </Button>
              <Button onClick={() => onAnswer({ value })}>提交</Button>
            </DialogFooter>
          </div>
        ) : (
          <DialogFooter>
            <Button variant="outline" onClick={onCancel}>
              取消
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
