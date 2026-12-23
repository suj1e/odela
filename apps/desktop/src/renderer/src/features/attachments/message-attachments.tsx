import { CircleAlertIcon, ExternalLinkIcon, FileTextIcon, FolderOpenIcon, RotateCwIcon } from 'lucide-react'
import { useState } from 'react'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from '@/components/ui/attachment'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Attachment as AttachmentMeta } from '@shared/protocol'
import { describeBridgeError } from '@/bridge/desktop-bridge'
import { attachmentUrl, formatAttachmentSize } from './attachment-url'

interface MessageAttachmentsProps {
  botId: string
  attachments: AttachmentMeta[]
  onOpen: (input: { botId: string; attachmentId: string; name: string }) => Promise<void>
  onReveal: (input: { botId: string; attachmentId: string; name: string }) => Promise<void>
}

type AttachmentItemProps = Pick<MessageAttachmentsProps, 'botId' | 'onOpen' | 'onReveal'> & {
  attachment: AttachmentMeta
}

function ImageAttachment({
  botId,
  attachment,
  onOpen,
  onReveal,
}: AttachmentItemProps) {
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [preview, setPreview] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const src = attachmentUrl(botId, attachment.id)

  const run = async (action: () => Promise<void>) => {
    setActionError(null)
    try {
      await action()
    } catch (cause) {
      setActionError(`无法打开附件：${describeBridgeError(cause)}`)
    }
  }

  if (failed) {
    return (
      <Attachment state="error" size="sm">
        <AttachmentMedia variant="icon">
          <CircleAlertIcon aria-hidden="true" />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>{attachment.name}</AttachmentTitle>
          <AttachmentDescription>附件不可用</AttachmentDescription>
        </AttachmentContent>
        <AttachmentActions>
          <AttachmentAction
            aria-label={`重试加载 ${attachment.name}`}
            onClick={() => {
              setFailed(false)
              setAttempt((value) => value + 1)
            }}
          >
            <RotateCwIcon aria-hidden="true" />
          </AttachmentAction>
        </AttachmentActions>
      </Attachment>
    )
  }

  return (
    <>
      <Attachment orientation="vertical" size="sm" state="done">
        <AttachmentMedia variant="image">
          <img
            key={attempt}
            src={src}
            alt={attachment.name}
            className="object-cover"
            onError={() => setFailed(true)}
          />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle title={attachment.name}>{attachment.name}</AttachmentTitle>
          <AttachmentDescription>{formatAttachmentSize(attachment.size)}</AttachmentDescription>
        </AttachmentContent>
        <AttachmentTrigger
          aria-label={`预览图片 ${attachment.name}`}
          onClick={() => setPreview(true)}
        />
        <AttachmentActions>
          <AttachmentAction
            aria-label={`在文件夹显示 ${attachment.name}`}
            onClick={() =>
              void run(() => onReveal({ botId, attachmentId: attachment.id, name: attachment.name }))
            }
          >
            <FolderOpenIcon aria-hidden="true" />
          </AttachmentAction>
        </AttachmentActions>
      </Attachment>
      {actionError ? (
        <p role="alert" className="text-xs text-destructive">
          {actionError}
        </p>
      ) : null}
      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{attachment.name}</DialogTitle>
            <DialogDescription className="sr-only">图片预览</DialogDescription>
          </DialogHeader>
          <img
            src={src}
            alt={attachment.name}
            className="max-h-[70vh] w-full rounded-lg object-contain"
            onError={() => setFailed(true)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void run(() => onOpen({ botId, attachmentId: attachment.id, name: attachment.name }))}
          >
            用系统应用打开
          </Button>
        </DialogContent>
      </Dialog>
    </>
  )
}

function FileAttachment({
  botId,
  attachment,
  onOpen,
  onReveal,
}: AttachmentItemProps) {
  const [actionError, setActionError] = useState<string | null>(null)
  const run = async (action: () => Promise<void>) => {
    setActionError(null)
    try {
      await action()
    } catch (cause) {
      setActionError(`无法打开附件：${describeBridgeError(cause)}`)
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <Attachment size="sm" state="done">
        <AttachmentMedia variant="icon">
          <FileTextIcon aria-hidden="true" />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle title={attachment.name}>{attachment.name}</AttachmentTitle>
          <AttachmentDescription>
            {attachment.mime} · {formatAttachmentSize(attachment.size)}
          </AttachmentDescription>
        </AttachmentContent>
        <AttachmentActions>
          <AttachmentAction
            aria-label={`打开附件 ${attachment.name}`}
            onClick={() =>
              void run(() => onOpen({ botId, attachmentId: attachment.id, name: attachment.name }))
            }
          >
            <ExternalLinkIcon aria-hidden="true" />
          </AttachmentAction>
          <AttachmentAction
            aria-label={`在文件夹显示 ${attachment.name}`}
            onClick={() =>
              void run(() => onReveal({ botId, attachmentId: attachment.id, name: attachment.name }))
            }
          >
            <FolderOpenIcon aria-hidden="true" />
          </AttachmentAction>
        </AttachmentActions>
      </Attachment>
      {actionError ? (
        <p role="alert" className="text-xs text-destructive">
          {actionError}
        </p>
      ) : null}
    </div>
  )
}

export function MessageAttachments({ botId, attachments, onOpen, onReveal }: MessageAttachmentsProps) {
  if (attachments.length === 0) return null
  return (
    <AttachmentGroup className="flex-wrap overflow-visible py-0">
      {attachments.map((attachment) =>
        attachment.kind === 'image' ? (
          <ImageAttachment
            key={attachment.id}
            botId={botId}
            attachment={attachment}
            onOpen={onOpen}
            onReveal={onReveal}
          />
        ) : (
          <FileAttachment
            key={attachment.id}
            botId={botId}
            attachment={attachment}
            onOpen={onOpen}
            onReveal={onReveal}
          />
        ),
      )}
    </AttachmentGroup>
  )
}
