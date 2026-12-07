import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ArrowUp, Plus, Square } from 'lucide-react'
import type { PromptImage, WorkspaceSlashCommand } from '@shared/protocol'
import { cn } from 'cn'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { ContextMeter, type ContextBreakdown } from './ContextMeter'
import type { TokenUsage } from './context/context-usage'
import { ModelPicker } from './ModelPicker'
import { ComposerOverflowMenu } from './ComposerOverflowMenu'
import { ComposerQueueMenu } from './ComposerQueueMenu'
import { ComposerResizeHandle } from './ComposerResizeHandle'
import { LOCAL_COMMANDS, type SessionAction } from './composer-options'
import { buildSlashCommands } from './command-registry'
import { SlashCommandMenu, type SlashMenuItem } from './SlashCommandMenu'
import { filterSlashCommands, filterSubcommands, parseSlashContext } from './slash'
import { useComposerHistory } from './useComposerHistory'
import { useComposerPrediction } from './useComposerPrediction'
import { attachmentErrorKey } from './prompt-attachments'
import { ComposerAttachmentTray } from './ComposerAttachmentTray'
import { useComposerAttachments } from './useComposerAttachments'

interface ChatComposerProps {
  sessionId: string
  running: boolean
  loading: boolean
  commands: WorkspaceSlashCommand[]
  history: string[]
  contextUsage?: { tokens: number; contextWindow: number; percent: number }
  breakdown?: ContextBreakdown
  usageTotals?: TokenUsage
  model?: string
  thinking?: string
  canSteer?: boolean
  canFollowUp?: boolean
  canPredict?: boolean
  onSessionAction?: (action: SessionAction) => void
  onSend: (
    text: string,
    images: PromptImage[],
    streamingBehavior?: 'steer' | 'followUp'
  ) => Promise<void>
  onStop: () => Promise<void>
}

export interface ChatComposerHandle {
  addFiles: (files: FileList | File[]) => Promise<void>
  focus: () => void
}

export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(
  function ChatComposer(
    {
      sessionId,
      running,
      loading,
      commands,
      history,
      contextUsage,
      breakdown,
      usageTotals,
      model,
      thinking,
      canSteer = true,
      canFollowUp = true,
      canPredict = false,
      onSessionAction,
      onSend,
      onStop
    },
    ref
  ): React.JSX.Element {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const {
    attachments,
    images,
    addFiles,
    removeAttachment,
    removeImage,
    clear: clearAttachments,
    markErrors
  } = useComposerAttachments()
  const [slashIndex, setSlashIndex] = useState(0)
  const [slashDismissed, setSlashDismissed] = useState(false)
  const [queueMode, setQueueMode] = useState<'steer' | 'followUp'>('followUp')
  const [compact, setCompact] = useState(false)
  const composerRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const addFilesRef = useRef<(files: FileList | File[]) => Promise<void>>(async () => {})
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

  const allCommands = buildSlashCommands(commands, LOCAL_COMMANDS)
  const groupLabel = (group: string): string => t(`chat.composer.groups.${group}`)
  const slashContext = slashDismissed ? null : parseSlashContext(draft, allCommands)
  const slashItems: SlashMenuItem[] = []
  if (slashContext?.mode === 'command') {
    for (const command of filterSlashCommands(allCommands, slashContext.query)) {
      const subcommands = command.subcommands?.length ?? 0
      slashItems.push({
        key: `command-${command.name}`,
        value: command.name,
        label: <span className="font-mono text-foreground">/{command.name}</span>,
        description: command.description || command.inputHint || '',
        hint:
          subcommands > 0
            ? command.name === 'skill'
              ? t('chat.composer.skillCount', { count: subcommands })
              : t('chat.composer.subcommandCount', { count: subcommands })
            : command.source || undefined,
        group: groupLabel(command.group),
        run: () => chooseCommand(command.name)
      })
    }
  } else if (slashContext?.mode === 'subcommand') {
    for (const subcommand of filterSubcommands(
      slashContext.command,
      slashContext.query
    )) {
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
  const attachmentBlocked = attachments.some((attachment) => attachment.error)
  const hasContent = draft.trim().length > 0 || images.length > 0 || attachments.length > 0
  const canSend = hasContent && !attachmentBlocked && !sending && !loading && (!running || canQueue)

  function chooseCommand(name: string): void {
    setDraft(`/${name} `)
    clearPrediction()
    resetHistory()
    setSlashIndex(0)
    setSlashDismissed(false)
    textareaRef.current?.focus()
  }

  function chooseSubcommand(command: string, name: string): void {
    setDraft(command === 'skill' ? `skill:${name} ` : `/${command} ${name} `)
    clearPrediction()
    resetHistory()
    setSlashIndex(0)
    setSlashDismissed(true)
    textareaRef.current?.focus()
  }

  addFilesRef.current = addFiles

  useImperativeHandle(
    ref,
    () => ({
      addFiles: (files) => addFilesRef.current(files),
      focus: () => textareaRef.current?.focus()
    }),
    []
  )

  async function send(behavior?: 'steer' | 'followUp'): Promise<void> {
    const text = draft.trim()
    const local = /^\/(info|history|goal|recap)\s*$/.exec(text)?.[1] as
      | SessionAction
      | undefined
    if (local && !images.length && !attachments.length) {
      onSessionAction?.(local)
      setDraft('')
      clearPrediction()
      resetHistory()
      setSlashDismissed(false)
      return
    }
    if (!hasContent || attachmentBlocked || (running && !canQueue)) return

    setSending(true)
    let outgoingText = text
    let outgoingImages = images
    try {
      const pathAttachments = attachments.filter(
        (attachment) => !attachment.error && attachment.path
      )
      if (pathAttachments.length) {
        const prepared = await window.odela.attachments.prepare(
          pathAttachments.map(({ id, name, path, size, mimeType }) => ({
            id,
            name,
            path,
            size,
            mimeType
          }))
        )
        if (prepared.errors.length) {
          markErrors(prepared.errors)
          toast.error(t(attachmentErrorKey(prepared.errors[0].code)))
          setSending(false)
          return
        }
        outgoingImages = [...images, ...prepared.images]
        outgoingText = [text, prepared.text].filter(Boolean).join('\n\n')
      }
    } catch {
      toast.error(t('chat.composer.prepareFailed'))
      setSending(false)
      return
    }

    setDraft('')
    clearPrediction()
    resetHistory()
    setSlashDismissed(false)
    clearAttachments()
    try {
      await onSend(outgoingText, outgoingImages, running ? effectiveQueueMode : behavior)
    } catch {
      toast.error(t('chat.errors.promptFailed'))
    } finally {
      setSending(false)
    }
  }

  return (
    <div ref={composerRef} className="chat-rail shrink-0 pb-4">
      {slashContext ? (
        <SlashCommandMenu
          heading={
            slashContext.mode === 'subcommand'
              ? `/${slashContext.command.name}`
              : t('chat.composer.heading')
          }
          items={slashItems}
          activeIndex={activeSlashIndex}
          onHover={setSlashIndex}
          empty={
            slashContext.mode === 'subcommand'
              ? t('chat.composer.noSubcommands')
              : t('chat.composer.noCommands')
          }
        />
      ) : null}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files) void addFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <form
        className="group/composer relative"
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <ComposerResizeHandle textareaRef={textareaRef} sessionId={sessionId} />
      <InputGroup className={cn('chat-composer min-h-0 items-end rounded-2xl border-border bg-surface p-2 shadow-sm', running && 'thinking-neon')}>
        <ComposerAttachmentTray
          attachments={attachments}
          images={images}
          onRemoveAttachment={removeAttachment}
          onRemoveImage={removeImage}
        />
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
              void addFiles(event.clipboardData.files)
            }
          }}
          placeholder={t('chat.composer.placeholder')}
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
            {t('chat.composer.acceptPrediction', { prediction })}
          </div>
        ) : null}
        <InputGroupAddon align="block-end" className="flex-nowrap gap-1.5 overflow-hidden">
          <InputGroupButton
            type="button"
            size="icon-sm"
            variant="outline"
            className="rounded-full"
            aria-label={t('chat.composer.addFiles')}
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
              totals={usageTotals}
              model={model}
              thinking={thinking}
              sessionId={sessionId}
            />
          ) : null}
          {compact ? (
            <ComposerOverflowMenu
              running={running}
              canQueue={canQueue}
              canSteer={canSteer}
              canFollowUp={canFollowUp}
              onQueueMode={setQueueMode}
            />
          ) : null}
          <div className="ml-auto flex items-center gap-1">
            {!compact && running && canQueue ? (
              <ComposerQueueMenu
                mode={effectiveQueueMode}
                canSteer={canSteer}
                canFollowUp={canFollowUp}
                onMode={setQueueMode}
              />
            ) : null}
            <ModelPicker
              sessionId={sessionId}
              model={model}
              thinking={thinking}
              contextWindow={contextUsage?.contextWindow}
            />
            {!running || canSend ? (
              <InputGroupButton
                type={running ? 'button' : 'submit'}
                size="icon-sm"
                variant="default"
                aria-label={running ? t('chat.composer.queueSend') : t('chat.composer.send')}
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
                aria-label={t('chat.composer.stop')}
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
})
