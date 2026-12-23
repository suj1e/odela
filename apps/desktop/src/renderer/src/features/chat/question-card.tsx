import { ArrowUpIcon, CheckIcon, PlusIcon } from 'lucide-react'
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'
import type { Attachment, Message } from '@shared/protocol'
import { describeBridgeError } from '@/bridge/desktop-bridge'
import type { AnswerOutcome } from '@/state/app-store'
import { AttachmentDraftRow, useAttachmentDraft } from '@/features/attachments/attachment-draft'
import { MessageAttachments } from '@/features/attachments/message-attachments'

interface QuestionCardProps {
  botId: string
  message: Message
  botName: string
  disabled: boolean
  onAnswer: (questionId: string, text: string, attachmentIds: string[]) => Promise<AnswerOutcome>
  onPickAttachments: (botId: string, maxCount: number) => Promise<Attachment[]>
  onDiscardAttachment: (botId: string, attachmentId: string) => Promise<void>
  onOpenAttachment: (input: { botId: string; attachmentId: string; name: string }) => Promise<void>
  onRevealAttachment: (input: { botId: string; attachmentId: string; name: string }) => Promise<void>
}

export function QuestionCard({
  botId,
  message,
  botName,
  disabled,
  onAnswer,
  onPickAttachments,
  onDiscardAttachment,
  onOpenAttachment,
  onRevealAttachment,
}: QuestionCardProps) {
  const [reply, setReply] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const questionTextId = useId()
  const answered = message.answered === true
  const draft = useAttachmentDraft({ botId, onPick: onPickAttachments, onDiscard: onDiscardAttachment })
  const locked = answered || pending || disabled
  const hasAttachments = draft.attachments.length > 0

  const submit = async (raw: string) => {
    const text = raw.trim()
    if ((!text && !hasAttachments) || locked || draft.picking) return
    setPending(true)
    setError(null)
    try {
      const outcome = await onAnswer(
        message.id,
        text,
        draft.attachments.map((item) => item.id),
      )
      if (outcome.status === 'answered' || outcome.status === 'already_answered' || outcome.status === 'stale') {
        setReply('')
        draft.clear()
      }
    } catch (cause) {
      setError(`回复失败：${describeBridgeError(cause)}。请重试。`)
    } finally {
      setPending(false)
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void submit(reply)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit(reply)
    }
  }

  return (
    <div
      className={cn(
        'message-bubble flex w-fit flex-col gap-2.5 rounded-xl border p-3.5',
        answered ? 'border-border bg-secondary/40' : 'border-border bg-secondary/60',
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold">
        {answered ? (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <CheckIcon className="size-3.5" aria-hidden="true" />
            已回复
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
            {botName} 需要你拍板
          </span>
        )}
      </div>
      <p
        id={questionTextId}
        className={cn(
          'text-sm leading-relaxed break-words whitespace-pre-wrap',
          answered ? 'text-muted-foreground' : 'text-foreground',
        )}
      >
        {message.text}
      </p>
      {message.attachments && message.attachments.length > 0 ? (
        <MessageAttachments
          botId={botId}
          attachments={message.attachments}
          onOpen={onOpenAttachment}
          onReveal={onRevealAttachment}
        />
      ) : null}

      {!answered ? (
        <>
          {message.options && message.options.length > 0 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby={questionTextId}>
              {message.options.map((option) => (
                <Button
                  key={option}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={locked || draft.picking}
                  onClick={() => void submit(option)}
                >
                  {option}
                </Button>
              ))}
            </div>
          ) : null}
          <AttachmentDraftRow draft={draft} offline={disabled || pending} />
          <form onSubmit={onSubmit} aria-label={`回答 ${botName} 的提问`}>
            <InputGroup className="h-9 rounded-full border-border bg-background/60">
              <InputGroupAddon align="inline-start">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="rounded-full"
                  aria-label="添加附件"
                  disabled={locked || draft.picking}
                  onClick={() => void draft.pick()}
                >
                  {draft.picking ? <Spinner aria-label="正在导入附件" /> : <PlusIcon aria-hidden="true" />}
                </Button>
              </InputGroupAddon>
              <InputGroupInput
                value={reply}
                onChange={(event) => setReply(event.target.value)}
                onKeyDown={onKeyDown}
                placeholder={`回复 ${botName}…`}
                aria-label={`回复 ${botName} 的提问`}
                disabled={locked}
                spellCheck={false}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="submit"
                  size="icon-sm"
                  variant="default"
                  className="rounded-full"
                  aria-label="发送回复"
                  disabled={locked || draft.picking || (!reply.trim() && !hasAttachments)}
                >
                  {pending ? <Spinner aria-label="正在发送回复" /> : <ArrowUpIcon aria-hidden="true" />}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </form>
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
