import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ArrowUp, Plus, Square } from 'lucide-react'
import { cn } from 'cn'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { ComposerShellHint } from './ComposerShellHint'
import { ContextMeter } from './ContextMeter'
import { ModelPicker } from './ModelPicker'
import { ComposerResizeHandle } from './ComposerResizeHandle'
import { buildSlashCommands } from './command-registry'
import { parseCompactCommand } from './compact-command'
import { SlashCommandMenu, type SlashMenuItem } from './SlashCommandMenu'
import { filterSlashCommands, filterSubcommands, parseSlashContext } from './slash'
import { useComposerHistory } from './useComposerHistory'
import { useComposerPrediction } from './useComposerPrediction'
import { attachmentErrorKey } from './prompt-attachments'
import { ComposerAttachmentTray } from './ComposerAttachmentTray'
import { useComposerAttachments } from './useComposerAttachments'
import type { ChatComposerHandle, ChatComposerProps } from './ChatComposer.types'

export type { ChatComposerHandle } from './ChatComposer.types'

export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(
  function ChatComposer(
    {
      sessionId,
      running,
      loading,
      blocked = false,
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
      canShell = false,
      queueShelf,
      onSend,
      onStop,
      onShell,
      onCompact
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

  const allCommands = buildSlashCommands(
    commands.some((command) => command.name === 'compact')
      ? commands
      : [
          ...commands,
          {
            name: 'compact',
            source: 'builtin',
            description: t('chat.composer.compact'),
            inputHint: t('chat.composer.compactHint')
          }
        ]
  )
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
  const attachmentBlocked = attachments.some((attachment) => attachment.error)
  const hasContent = draft.trim().length > 0 || images.length > 0 || attachments.length > 0
  const shellCommand = draft.trimStart()
  const shellDraft = canShell && shellCommand.startsWith('!')
  const shellExcluded = shellCommand.startsWith('!!')
  const canSend =
    hasContent &&
    !attachmentBlocked &&
    !sending &&
    !loading &&
    (shellDraft || (!blocked && (!running || canQueue)))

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
      focus: () => textareaRef.current?.focus(),
      setDraft: (text) => setDraft((current) => (current.trim() ? current : text)),
      getDraft: () => draft,
      replaceDraft: (text) => {
        setDraft(text)
        clearPrediction()
        resetHistory()
        setSlashIndex(0)
        setSlashDismissed(false)
      }
    }),
    [draft]
  )

  async function send(): Promise<void> {
    const text = draft.trim()
    const compact = parseCompactCommand(text)
    if (compact) {
      if (!onCompact || sending || loading || blocked) return
      if (images.length > 0 || attachments.length > 0) {
        toast.error(t('chat.compact.attachmentsUnsupported'))
        return
      }
      setSending(true)
      setDraft('')
      clearPrediction()
      resetHistory()
      setSlashDismissed(false)
      clearAttachments()
      try {
        await onCompact(compact.instructions)
      } catch {
        toast.error(t('chat.compact.failed'))
      } finally {
        setSending(false)
      }
      return
    }
    if (canShell && text.startsWith('!')) {
      const exclude = text.startsWith('!!')
      const command = (exclude ? text.slice(2) : text.slice(1)).trim()
      if (!command || sending || loading || !onShell) return
      if (images.length > 0 || attachments.length > 0) {
        toast.error(t('chat.shell.attachmentsUnsupported'))
        return
      }
      setSending(true)
      setDraft('')
      clearPrediction()
      resetHistory()
      setSlashDismissed(false)
      clearAttachments()
      try {
        await onShell(command, exclude)
      } catch {
        toast.error(t('chat.shell.failed'))
      } finally {
        setSending(false)
      }
      return
    }
    if (!hasContent || attachmentBlocked || blocked || (running && !canQueue)) return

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
      await onSend(
        outgoingText,
        outgoingImages,
        canFollowUp ? 'followUp' : canSteer ? 'steer' : undefined
      )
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
      {shellDraft && shellCommand.length > 1 ? (
        <ComposerShellHint excluded={shellExcluded} />
      ) : null}
      <InputGroup className={cn('chat-composer min-h-0 items-end rounded-[var(--radius-composer)] border-border !bg-transparent p-2 shadow-sm', running && 'thinking-neon')}>
        {queueShelf}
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
        <InputGroupAddon align="block-end" className="flex-nowrap gap-1.5 px-px">
          <InputGroupButton
            type="button"
            size="icon-sm"
            className="size-8 rounded-[var(--radius-control)] text-muted-foreground hover:bg-state-hover hover:text-foreground"
            aria-label={t('chat.composer.addFiles')}
            onClick={() => fileInputRef.current?.click()}
          >
            <Plus />
          </InputGroupButton>
          {contextUsage ? (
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
          <div className="ml-auto flex min-w-0 items-center gap-1">
            <ModelPicker sessionId={sessionId} model={model} thinking={thinking} />
            {!running || canSend ? (
              <InputGroupButton
                type={running ? 'button' : 'submit'}
                size="icon-sm"
                variant="default"
                aria-label={
                  shellDraft
                    ? t('chat.shell.run')
                    : running
                      ? t('chat.composer.queueSend')
                      : t('chat.composer.send')
                }
                className="size-8 shrink-0 rounded-[var(--radius-control)] disabled:bg-transparent disabled:text-muted-foreground/70"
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
                className="size-8 shrink-0 rounded-[var(--radius-control)]"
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
