import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronDown, Plus, Square, X } from 'lucide-react'
import type { PromptImage, WorkspaceSlashCommand } from '@shared/protocol'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { SuggestionsBar } from './SuggestionsBar'

interface ChatComposerProps {
  sessionId: string
  running: boolean
  loading: boolean
  commands: WorkspaceSlashCommand[]
  suggestions: Array<{ text: string; label?: string }>
  contextUsage?: { tokens: number; contextWindow: number; percent: number }
  breakdown?: ContextBreakdown
  model?: string
  thinking?: string
  canSteer?: boolean
  canFollowUp?: boolean
  editRequest?: { text: string; token: number } | null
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
  suggestions,
  contextUsage,
  breakdown,
  model,
  thinking,
  canSteer = true,
  canFollowUp = true,
  editRequest,
  onSend,
  onStop
}: ChatComposerProps): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const [images, setImages] = useState<PromptImage[]>([])
  const [sending, setSending] = useState(false)
  const [slashIndex, setSlashIndex] = useState(0)
  const [queueMode, setQueueMode] = useState<'steer' | 'followUp'>('followUp')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editRequest) return
    setDraft(editRequest.text)
    setSlashIndex(0)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }, [editRequest])

  const slashQuery =
    draft.startsWith('/') && !draft.includes(' ') ? draft.slice(1).toLowerCase() : null
  const slashCommands =
    slashQuery === null
      ? []
      : commands
          .filter((command) => command.name.toLowerCase().includes(slashQuery))
          .slice(0, 8)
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

  async function send(behavior?: 'steer' | 'followUp'): Promise<void> {
    const text = draft.trim()
    if ((!text && images.length === 0) || (running && !canQueue)) return
    setSending(true)
    setDraft('')
    const outgoing = images
    setImages([])
    try {
      await onSend(text, outgoing, running ? effectiveQueueMode : behavior)
    } finally {
      setSending(false)
    }
  }

  return (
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
      {!draft && images.length === 0 ? (
        <SuggestionsBar
          suggestions={suggestions}
          onPick={(text) => {
            setDraft(text)
            textareaRef.current?.focus()
          }}
        />
      ) : null}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
      <InputGroup className="min-h-0 items-end rounded-2xl border-[#dcd8cc] bg-[#fbfaf6] p-2 shadow-sm">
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
            if (event.nativeEvent.isComposing) return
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
              if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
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
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
        />
        <InputGroupAddon align="block-end" className="gap-1.5">
          <InputGroupButton
            type="button"
            size="icon-sm"
            variant="outline"
            className="rounded-full"
            aria-label="添加图片"
            onClick={() => fileInputRef.current?.click()}
          >
            <Plus className="size-4" />
          </InputGroupButton>
          <div className="ml-auto flex items-center gap-1">
            {contextUsage ? (
              <ContextMeter
                percent={contextPercent}
                used={contextUsage.tokens}
                limit={contextUsage.contextWindow}
                breakdown={breakdown}
              />
            ) : null}
            <ModelPicker sessionId={sessionId} model={model} thinking={thinking} />
            {running && canQueue ? (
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
                    <ChevronDown className="size-3" />
                  </InputGroupButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="top" className="w-52">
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
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {!running || canQueue ? (
              <InputGroupButton
                type={running ? 'button' : 'submit'}
                size="icon-sm"
                variant="default"
                aria-label={running ? '排队发送' : '发送'}
                className="rounded-full bg-[#25231e] text-white hover:bg-[#3a372f]"
                disabled={!canSend}
                {...(running ? { onClick: () => void send() } : {})}
              >
                <ArrowUp className="size-4" />
              </InputGroupButton>
            ) : null}
            {running ? (
              <InputGroupButton
                type="button"
                size="icon-sm"
                aria-label="停止"
                className="rounded-full bg-[#25231e] text-white hover:bg-[#3a372f]"
                onClick={() => void onStop()}
              >
                <Square className="size-3.5 fill-current" />
              </InputGroupButton>
            ) : null}
          </div>
        </InputGroupAddon>
      </InputGroup>
      </form>
    </div>
  )
}
