import { CircleAlertIcon, FileTextIcon, ImageIcon, XIcon } from 'lucide-react'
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
} from '@/components/ui/attachment'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { Attachment as AttachmentMeta } from '@shared/protocol'
import { describeBridgeError } from '@/bridge/desktop-bridge'
import { formatAttachmentSize } from './attachment-url'

export interface AttachmentDraftState {
  attachments: AttachmentMeta[]
  picking: boolean
  error: string | null
  pick(): Promise<void>
  remove(id: string): void
  clear(): void
}

export function useAttachmentDraft(options: {
  botId: string
  maxTotal?: number
  onPick: (botId: string, maxCount: number) => Promise<AttachmentMeta[]>
  onDiscard: (botId: string, attachmentId: string) => Promise<void>
}): AttachmentDraftState {
  const maxTotal = options.maxTotal ?? 10
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([])
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pick = async () => {
    if (picking) return
    if (attachments.length >= maxTotal) {
      setError('单条消息最多 10 个附件')
      return
    }
    setPicking(true)
    setError(null)
    try {
      const picked = await options.onPick(options.botId, maxTotal - attachments.length)
      setAttachments((prev) => {
        const ids = new Set(prev.map((item) => item.id))
        const merged = [...prev]
        for (const item of picked) if (!ids.has(item.id)) merged.push(item)
        return merged.slice(0, maxTotal)
      })
    } catch (cause) {
      setError(`无法添加附件：${describeBridgeError(cause)}`)
    } finally {
      setPicking(false)
    }
  }

  const remove = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id))
    setError(null)
    void options.onDiscard(options.botId, id).catch(() => undefined)
  }

  const clear = () => {
    setAttachments([])
    setError(null)
  }

  return { attachments, picking, error, pick, remove, clear }
}

export function AttachmentDraftRow({ draft, offline }: { draft: AttachmentDraftState; offline?: boolean }) {
  if (draft.attachments.length === 0 && !draft.picking && !draft.error) return null
  return (
    <div className="flex flex-col gap-2 pb-2">
      <AttachmentGroup className="px-1">
        {draft.picking ? (
          <Attachment state="uploading" size="sm">
            <AttachmentMedia variant="icon">
              <Spinner aria-label="正在导入附件" />
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>正在导入附件…</AttachmentTitle>
              <AttachmentDescription>请稍候</AttachmentDescription>
            </AttachmentContent>
          </Attachment>
        ) : null}
        {draft.attachments.map((attachment) => (
          <Attachment key={attachment.id} size="sm" state="done">
            <AttachmentMedia variant="icon">
              {attachment.kind === 'image' ? (
                <ImageIcon aria-hidden="true" />
              ) : (
                <FileTextIcon aria-hidden="true" />
              )}
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle title={attachment.name}>{attachment.name}</AttachmentTitle>
              <AttachmentDescription>
                {attachment.mime} · {formatAttachmentSize(attachment.size)}
              </AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction
                aria-label={`移除附件 ${attachment.name}`}
                disabled={offline}
                onClick={() => draft.remove(attachment.id)}
              >
                <XIcon aria-hidden="true" />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
        ))}
      </AttachmentGroup>
      {draft.error ? (
        <div className="flex items-center justify-between gap-2 px-2" role="alert">
          <span className="inline-flex items-center gap-1.5 text-xs text-destructive">
            <CircleAlertIcon className="size-3.5" aria-hidden="true" />
            {draft.error}
          </span>
          <Button type="button" variant="outline" size="xs" disabled={draft.picking || offline} onClick={() => void draft.pick()}>
            重试
          </Button>
        </div>
      ) : null}
    </div>
  )
}
