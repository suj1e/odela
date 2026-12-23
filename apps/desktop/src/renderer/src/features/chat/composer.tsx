import { ArrowUpIcon, PlusIcon } from 'lucide-react'
import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import type { Attachment } from '@shared/protocol'
import { describeBridgeError } from '@/bridge/desktop-bridge'
import { AttachmentDraftRow, useAttachmentDraft } from '@/features/attachments/attachment-draft'

interface ComposerProps {
  botId: string
  botName: string
  disabled: boolean
  value: string
  onChange: (value: string) => void
  onPickAttachments: (botId: string, maxCount: number) => Promise<Attachment[]>
  onDiscardAttachment: (botId: string, attachmentId: string) => Promise<void>
  onSend: (text: string, attachmentIds: string[]) => Promise<void>
}

export function Composer({
  botId,
  botName,
  disabled,
  value,
  onChange,
  onPickAttachments,
  onDiscardAttachment,
  onSend,
}: ComposerProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const valueRef = useRef(value)
  valueRef.current = value
  const hintId = useId()
  const draft = useAttachmentDraft({ botId, onPick: onPickAttachments, onDiscard: onDiscardAttachment })
  const hasText = value.trim().length > 0
  const hasAttachments = draft.attachments.length > 0
  const canSend = (hasText || hasAttachments) && !pending && !draft.picking && !disabled

  const send = async () => {
    const text = value.trim()
    if ((!text && !hasAttachments) || pending || draft.picking || disabled) return
    setPending(true)
    setError(null)
    try {
      await onSend(text, draft.attachments.map((item) => item.id))
      // 提交期间用户若继续输入，保留新草稿；仅清掉本次发送的文本。
      if (valueRef.current.trim() === text) onChange('')
      draft.clear()
    } catch (cause) {
      setError(`发送失败：${describeBridgeError(cause)}。请重试。`)
    } finally {
      setPending(false)
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void send()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void send()
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-6 pt-1 pb-3">
      <form onSubmit={onSubmit}>
        <AttachmentDraftRow draft={draft} offline={disabled || pending} />
        <InputGroup className="h-auto items-end gap-1 rounded-3xl border-border bg-secondary/60 p-1.5 shadow-none">
          <InputGroupAddon align="inline-start" className="pb-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label="添加附件"
              disabled={disabled || pending || draft.picking}
              onClick={() => void draft.pick()}
            >
              {draft.picking ? <Spinner aria-label="正在导入附件" /> : <PlusIcon aria-hidden="true" />}
            </Button>
          </InputGroupAddon>
          <InputGroupTextarea
            rows={1}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={disabled ? '连接恢复后可发送' : `Message ${botName}`}
            aria-label={`给 ${botName} 发消息`}
            aria-describedby={hintId}
            disabled={disabled}
            spellCheck={false}
            className="min-h-9 max-h-32 px-1 py-2"
          />
          {hasText || hasAttachments ? (
            <InputGroupAddon align="inline-end" className="pb-1">
              <InputGroupButton
                type="submit"
                size="icon-sm"
                variant="default"
                className="rounded-full"
                aria-label="发送消息"
                disabled={!canSend}
              >
                {pending ? <Spinner aria-label="正在发送" /> : <ArrowUpIcon aria-hidden="true" />}
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
        {error ? (
          <p role="alert" className="mt-2 px-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}
        <p id={hintId} className="mt-2 text-center text-xs text-muted-foreground">
          Enter 发送 · Shift+Enter 换行
        </p>
      </form>
    </div>
  )
}
