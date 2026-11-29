import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, ChevronDown, MoreHorizontal, Plus, ShieldCheck, Square, X } from 'lucide-react'
import type { PromptImage, WorkspaceSlashCommand } from '@shared/protocol'
import { cn } from 'cn'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentMedia
} from '@/components/ui/attachment'
import { ContextMeter, type ContextBreakdown } from './ContextMeter'
import { ModelPicker } from './ModelPicker'
import { ComposerOverflowMenu } from './ComposerOverflowMenu'
import { APPROVAL_LABELS, APPROVAL_MODES, LOCAL_COMMANDS, type SessionAction } from './composer-options'
import { SlashCommandMenu, type SlashMenuItem } from './SlashCommandMenu'
import { filterSlashCommands, filterSubcommands, parseSlashContext } from './slash'
import { useComposerHistory } from './useComposerHistory'
import { useComposerPrediction } from './useComposerPrediction'

interface ChatComposerProps {
  sessionId: string
  running: boolean
  loading: boolean
  commands: WorkspaceSlashCommand[]
  history: string[]
  contextUsage?: { tokens: number; contextWindow: number; percent: number }
  breakdown?: ContextBreakdown
  model?: string
  thinking?: string
  canSteer?: boolean
  canFollowUp?: boolean
  canPredict?: boolean
  approvalMode?: string
  onApproval?: (mode: string) => void
  onSessionAction?: (action: SessionAction) => void
  onSend: (
    text: string,
    images: PromptImage[],
    streamingBehavior?: 'steer' | 'followUp'
  ) => Promise<void>
  onStop: () => Promise<void>
}

export function ChatComposer({
  sessionId,
  running,
  loading,
  commands,
  history,
  contextUsage,
  breakdown,
  model,
  thinking,
  canSteer = true,
  canFollowUp = true,
  canPredict = false,
  approvalMode,
  onApproval,
  onSessionAction,
  onSend,
  onStop
}: ChatComposerProps): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const [images, setImages] = useState<PromptImage[]>([])
  const [sending, setSending] = useState(false)
  const [slashIndex, setSlashIndex] = useState(0)
  const [slashDismissed, setSlashDismissed] = useState(false)
  const [queueMode, setQueueMode] = useState<'steer' | 'followUp'>('followUp')
  const [compact, setCompact] = useState(false)
  const composerRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { prediction, clearPrediction } = useComposerPrediction({
    canPredict,
    draft,
    loading,
    running,
    sending,
    sessionId
  })
  const {
    historyIndex,
    recall: recallHistory,
    reset: resetHistory
  } = useComposerHistory({
    draft,
    history,
    onRecall: () => {
      clearPrediction()
      setSlashDismissed(false)
    },
    sessionId,
    setDraft,
    textareaRef
  })

  useEffect(() => {
    const element = composerRef.current
    if (!element) return
    const update = (): void => setCompact(element.clientWidth < 640)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const allCommands = [...LOCAL_COMMANDS, ...commands]
  const slashContext = slashDismissed ? null : parseSlashContext(draft, allCommands)
  const slashItems: SlashMenuItem[] = []
  if (slashContext?.mode === 'command') {
    for (const command of filterSlashCommands(allCommands, slashContext.query).slice(0, 8)) {
      const subcommands = command.subcommands?.length ?? 0
      slashItems.push({
        key: `command-${command.name}`,
        value: command.name,
        label: <span className="font-mono text-foreground">/{command.name}</span>,
        description: command.description || command.inputHint || '',
        hint: subcommands > 0 ? `${subcommands} 个子命令` : command.source || undefined,
        run: () => chooseCommand(command.name)
      })
    }
  } else if (slashContext?.mode === 'subcommand') {
    for (const subcommand of filterSubcommands(
      slashContext.command,
      slashContext.query
    ).slice(0, 8)) {
      slashItems.push({
        key: `subcommand-${slashContext.command.name}-${subcommand.name}`,
        value: `${slashContext.command.name} ${subcommand.name}`,
        label: <span className="font-mono text-foreground">{subcommand.name}</span>,
        description: subcommand.description || '',
        hint: subcommand.usage,
        run: () => chooseSubcommand(slashContext.command.name, subcommand.name)
      })
    }
  }
  const activeSlashIndex = slashItems.length
    ? Math.min(slashIndex, slashItems.length - 1)
    : 0
  const contextPercent = contextUsage?.percent ?? 0
  const canQueue = running && (canSteer || canFollowUp)
  const effectiveQueueMode: 'steer' | 'followUp' = !canSteer
    ? 'followUp'
    : !canFollowUp
      ? 'steer'
      : queueMode
  const canSend =
    (draft.trim().length > 0 || images.length > 0) && !sending && !loading && (!running || canQueue)

  function chooseCommand(name: string): void {
    setDraft(`/${name} `)
    clearPrediction()
    resetHistory()
    setSlashIndex(0)
    setSlashDismissed(false)
    textareaRef.current?.focus()
  }

  function chooseSubcommand(command: string, name: string): void {
    setDraft(`/${command} ${name} `)
    clearPrediction()
    resetHistory()
    setSlashIndex(0)
    setSlashDismissed(true)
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

  async function send(behavior?: 'steer' | 'followUp'): Promise<void> {
    const text = draft.trim()
    const local = /^\/(info|history|compact|goal|recap)\s*$/.exec(text)?.[1] as
      | SessionAction
      | undefined
    if (local && !images.length) {
      onSessionAction?.(local)
      setDraft('')
      clearPrediction()
      resetHistory()
      setSlashDismissed(false)
      return
    }
    if ((!text && images.length === 0) || (running && !canQueue)) return
    setSending(true)
    setDraft('')
    clearPrediction()
    resetHistory()
    setSlashDismissed(false)
    const outgoing = images
    setImages([])
    try {
      await onSend(text, outgoing, running ? effectiveQueueMode : behavior)
    } finally {
      setSending(false)
    }
  }

  return (
    <div ref={composerRef} className="shrink-0 px-5 pb-4">
      {slashContext ? (
        <SlashCommandMenu
          heading={slashContext.mode === 'subcommand' ? `/${slashContext.command.name}` : '命令'}
          items={slashItems}
          activeIndex={activeSlashIndex}
          onHover={setSlashIndex}
          empty={
            slashContext.mode === 'subcommand'
              ? '没有匹配的子命令。'
              : '没有匹配的命令。'
          }
        />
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
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
      <InputGroup className={cn('min-h-0 items-end rounded-2xl border-border bg-card p-2 shadow-sm', running && 'thinking-neon')}>
        {images.length ? (
          <InputGroupAddon align="block-start" className="flex-wrap">
            {images.map((image, index) => (
              <Attachment key={`${image.mimeType}-${index}`} orientation="vertical" size="sm">
                <AttachmentMedia variant="image">
                  <img src={`data:${image.mimeType};base64,${image.data}`} alt="" />
                </AttachmentMedia>
                <AttachmentActions>
                  <AttachmentAction
                    aria-label="移除图片"
                    onClick={() =>
                      setImages((current) => current.filter((_, imageIndex) => imageIndex !== index))
                    }
                  >
                    <X />
                  </AttachmentAction>
                </AttachmentActions>
              </Attachment>
            ))}
          </InputGroupAddon>
        ) : null}
        <InputGroupTextarea
          ref={textareaRef}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            resetHistory()
            setSlashIndex(0)
            setSlashDismissed(false)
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
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Tab' && prediction) {
              event.preventDefault()
              const next = draft + prediction
              setDraft(next)
              clearPrediction()
              resetHistory()
              requestAnimationFrame(() => {
                const textarea = textareaRef.current
                textarea?.focus()
                textarea?.setSelectionRange(next.length, next.length)
              })
              return
            }
            if (slashContext) {
              if (event.key === 'ArrowDown' && slashItems.length > 0) {
                event.preventDefault()
                setSlashIndex((index) => (Math.min(index, slashItems.length - 1) + 1) % slashItems.length)
                return
              }
              if (event.key === 'ArrowUp' && slashItems.length > 0) {
                event.preventDefault()
                setSlashIndex(
                  (index) =>
                    (Math.max(index, 0) - 1 + slashItems.length) % slashItems.length
                )
                return
              }
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.metaKey &&
                !event.ctrlKey &&
                slashItems.length > 0
              ) {
                event.preventDefault()
                slashItems[activeSlashIndex]?.run()
                return
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                setSlashDismissed(true)
                return
              }
            }
            if (!slashContext && !event.altKey && !event.metaKey && !event.ctrlKey) {
              const textarea = event.currentTarget
              const atStart = textarea.selectionStart === 0 && textarea.selectionEnd === 0
              if (
                event.key === 'ArrowUp' &&
                (historyIndex >= 0 || !draft.trim() || atStart)
              ) {
                if (recallHistory(-1)) {
                  event.preventDefault()
                  return
                }
              }
              if (event.key === 'ArrowDown' && historyIndex >= 0) {
                if (recallHistory(1)) {
                  event.preventDefault()
                  return
                }
              }
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
        />
        {prediction && draft.trim() ? (
          <div className="flex items-center gap-1.5 px-2 pb-1 text-[11px] text-muted-foreground">
            <Kbd>Tab</Kbd>
            接受预测：{prediction}
          </div>
        ) : null}
        <InputGroupAddon align="block-end" className="flex-nowrap gap-1.5 overflow-hidden">
          <InputGroupButton
            type="button"
            size="icon-sm"
            variant="outline"
            className="rounded-full"
            aria-label="添加图片"
            onClick={() => fileInputRef.current?.click()}
          >
            <Plus />
          </InputGroupButton>
          {!compact && contextUsage ? (
            <ContextMeter
              percent={contextPercent}
              used={contextUsage.tokens}
              limit={contextUsage.contextWindow}
              breakdown={breakdown}
            />
          ) : null}
          {!compact ? (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <InputGroupButton
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1 rounded-full px-2 text-[10px]"
                    aria-label="审批模式"
                  >
                    <ShieldCheck data-icon="inline-start" />
                    {APPROVAL_LABELS[approvalMode ?? 'always-ask'] ?? '审批'}
                    <ChevronDown data-icon="inline-end" />
                  </InputGroupButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="top" className="w-48">
                  <DropdownMenuGroup>
                    {APPROVAL_MODES.map(([mode, label]) => (
                      <DropdownMenuItem key={mode} onSelect={() => onApproval?.(mode)}>
                        <Check className={cn('opacity-0', approvalMode === mode && 'opacity-100')} />
                        {label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <ModelPicker sessionId={sessionId} model={model} thinking={thinking} />
            </>
          ) : (
            <ComposerOverflowMenu
              approvalMode={approvalMode}
              running={running}
              canQueue={canQueue}
              canSteer={canSteer}
              canFollowUp={canFollowUp}
              onApproval={onApproval}
              onQueueMode={setQueueMode}
            />
          )}
          <div className="ml-auto flex items-center gap-1">
            {!compact && running && canQueue ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <InputGroupButton
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1 rounded-full px-2 text-[10px]"
                    aria-label={`排队方式：${effectiveQueueMode === 'steer' ? '插入当前' : '下一轮'}`}
                  >
                    {effectiveQueueMode === 'steer' ? '插入' : '下一轮'}
                    <ChevronDown data-icon="inline-end" />
                  </InputGroupButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="top" className="w-52">
                  <DropdownMenuGroup>
                    {canSteer ? (
                      <DropdownMenuItem onSelect={() => setQueueMode('steer')}>
                        插入当前 turn
                      </DropdownMenuItem>
                    ) : null}
                    {canFollowUp ? (
                      <DropdownMenuItem onSelect={() => setQueueMode('followUp')}>
                        下一轮发送
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {!running || canSend ? (
              <InputGroupButton
                type={running ? 'button' : 'submit'}
                size="icon-sm"
                variant="default"
                aria-label={running ? '排队发送' : '发送'}
                className="rounded-full"
                disabled={!canSend}
                {...(running ? { onClick: () => void send() } : {})}
              >
                <ArrowUp />
              </InputGroupButton>
            ) : null}
            {running ? (
              <InputGroupButton
                type="button"
                size="icon-sm"
                aria-label="停止"
                className="rounded-full"
                onClick={() => void onStop()}
              >
                <Square className="fill-current" />
              </InputGroupButton>
            ) : null}
          </div>
        </InputGroupAddon>
      </InputGroup>
      </form>
    </div>
  )
}
