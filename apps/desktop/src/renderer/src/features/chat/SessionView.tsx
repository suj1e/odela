import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Loader2, Plus, Square, X } from 'lucide-react'
import type {
  PromptImage,
  WorkspaceEvent,
  WorkspaceMessage,
  WorkspaceSession,
  WorkspaceSnapshot,
  WorkspaceTool,
  WorkspaceUiAnswer,
  WorkspaceUiRequest
} from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea
} from '@/components/ui/input-group'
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
import { ModelPicker } from './ModelPicker'
import { QueueBar } from './QueueBar'
import { ToolCard } from './ToolCard'
import { ThinkingBlock } from './ThinkingBlock'
import { TodoCard } from './TodoCard'
import { WorkingRow } from './WorkingRow'
import {
  applyEvent,
  displayMessages,
  emptyChatState,
  fromSnapshot,
  type ChatState
} from './session-state'

type ContextUsage = NonNullable<WorkspaceSnapshot['state']>['contextUsage']

export function SessionView({
  session,
  onContext
}: {
  session: WorkspaceSession
  onContext?: (usage: ContextUsage) => void
}): React.JSX.Element {
  const [state, setState] = useState<ChatState>(emptyChatState)
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [slashIndex, setSlashIndex] = useState(0)
  const [images, setImages] = useState<PromptImage[]>([])
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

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

  useEffect(() => {
    onContext?.(state.snapshot?.state?.contextUsage)
  }, [state.snapshot?.state?.contextUsage, onContext])

  const messages = displayMessages(state)
  const request = state.uiRequests[0]
  const currentModel = state.snapshot?.state?.model ?? state.snapshot?.session.model
  const currentThinking = state.snapshot?.state?.thinkingLevel
  const runningTool = Object.values(state.tools).find((tool) => tool.status === 'running')
  const contextPercent = state.snapshot?.state?.contextUsage?.percent ?? 0
  const workingLabel = runningTool
    ? `${runningTool.name}${runningTool.intent ? ` · ${runningTool.intent}` : ''}`
    : '正在思考…'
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

  async function addImages(files: FileList | File[]): Promise<void> {
    const selected = [...files].filter((file) => file.type.startsWith('image/')).slice(0, 4)
    const next = await Promise.all(
      selected.map(async (file) => {
        const { promise, resolve, reject } = Promise.withResolvers<string>()
        const reader = new FileReader()
        reader.onload = () => {
          const result = String(reader.result)
          resolve(result.slice(result.indexOf(',') + 1))
        }
        reader.onerror = () => reject(reader.error ?? new Error('read image failed'))
        reader.readAsDataURL(file)
        const data = await promise
        return {
          type: 'image' as const,
          data,
          mimeType: file.type,
          detail: 'auto' as const
        }
      })
    )
    setImages((current) => [...current, ...next].slice(0, 4))
  }

  async function send(): Promise<void> {
    const text = draft.trim()
    if ((!text && images.length === 0) || sending || loading) return
    setSending(true)
    setDraft('')
    const outgoing = images
    setImages([])
    try {
      await window.odela.core.prompt(session.id, text, outgoing.length ? outgoing : undefined)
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
                        {streaming ? (
                          <div className="mb-1 flex items-center gap-1.5 px-3 text-[11px] text-muted-foreground">
                            <Loader2 className="size-3 animate-spin" />
                            streaming
                          </div>
                        ) : null}
                        <MessageBody message={message} tools={state.tools} />
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ))}
                {state.snapshot?.state?.todoPhases?.length ? (
                  <TodoCard phases={state.snapshot.state.todoPhases} />
                ) : null}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      {state.running ? <WorkingRow label={workingLabel} percent={contextPercent} /> : null}
      {state.queue.steering.length + state.queue.followUp.length > 0 ? (
        <div className="flex shrink-0 px-5 pb-1">
          <QueueBar
            steering={state.queue.steering}
            followUp={state.queue.followUp}
            onRemove={(queue, message) => void queueAction('remove', queue, message)}
            onPromote={(message) => void queueAction('promote', undefined, message)}
            onClear={() => void queueAction('clear')}
          />
        </div>
      ) : null}

      <div className="shrink-0 px-5 pb-4">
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
        {images.length ? (
          <div className="mb-2 flex flex-wrap gap-2">
            {images.map((image, index) => (
              <div
                key={`${image.mimeType}-${index}`}
                className="group relative size-16 overflow-hidden rounded-lg border border-border"
              >
                <img
                  src={`data:${image.mimeType};base64,${image.data}`}
                  alt=""
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  className="absolute top-1 right-1 rounded-full bg-background/80 p-0.5 opacity-0 group-hover:opacity-100"
                  aria-label="移除图片"
                  onClick={() => setImages((current) => current.filter((_, i) => i !== index))}
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files) void addImages(event.target.files)
            event.target.value = ''
          }}
        />
        <InputGroup className="min-h-0 items-end rounded-2xl border-[#dcd8cc] bg-[#fbfaf6] p-2 shadow-sm">
          <InputGroupTextarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              setSlashIndex(0)
            }}
            onPaste={(event) => {
              if (event.clipboardData.files.length > 0) {
                event.preventDefault()
                void addImages(event.clipboardData.files)
              }
            }}
            placeholder="继续输入，或用 / 呼出命令"
            className="min-h-14 px-2 text-sm"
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
          <InputGroupAddon align="block-end" className="gap-1.5">
            <InputGroupButton
              size="icon-sm"
              variant="outline"
              className="rounded-full"
              aria-label="添加附件"
              onClick={() => fileInputRef.current?.click()}
            >
              <Plus className="size-4" />
            </InputGroupButton>
            <div className="ml-auto flex items-center gap-1">
              <ModelPicker
                sessionId={session.id}
                model={currentModel}
                thinking={currentThinking}
              />
              {state.running ? (
                <InputGroupButton
                  size="icon-sm"
                  aria-label="停止"
                  className="rounded-full bg-[#25231e] text-white hover:bg-[#3a372f]"
                  onClick={() => void stop()}
                >
                  <Square className="size-3.5 fill-current" />
                </InputGroupButton>
              ) : (
                <InputGroupButton
                  size="icon-sm"
                  variant="default"
                  aria-label="发送"
                  className="rounded-full bg-[#25231e] text-white hover:bg-[#3a372f]"
                  disabled={(!draft.trim() && images.length === 0) || sending || loading}
                  onClick={() => void send()}
                >
                  <ArrowUp className="size-4" />
                </InputGroupButton>
              )}
            </div>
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
          return <ThinkingBlock key={part.id} text={part.text ?? ''} />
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
