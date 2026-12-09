import { FileCode2, FileImage, FileText, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PromptImage } from '@shared/protocol'
import { InputGroupAddon } from '@/components/ui/input-group'
import { formatBytes } from '@/lib/format'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle
} from '@/components/ui/attachment'
import {
  attachmentErrorKey,
  attachmentKindLabel,
  type ComposerAttachment
} from './prompt-attachments'

export function ComposerAttachmentTray({
  attachments,
  images,
  onRemoveAttachment,
  onRemoveImage
}: {
  attachments: ComposerAttachment[]
  images: PromptImage[]
  onRemoveAttachment: (id: string) => void
  onRemoveImage: (index: number) => void
}): React.JSX.Element | null {
  const { t } = useTranslation()
  if (!attachments.length && !images.length) return null

  return (
    <InputGroupAddon align="block-start" className="flex-wrap">
      {attachments.map((attachment) =>
        attachment.previewUrl ? (
          <Attachment
            key={attachment.id}
            orientation="vertical"
            size="sm"
            state={attachment.error ? 'error' : 'done'}
          >
            <AttachmentMedia variant="image">
              <img src={attachment.previewUrl} alt="" />
            </AttachmentMedia>
            <AttachmentActions>
              <AttachmentAction
                aria-label={t('chat.composer.removeFile', { name: attachment.name })}
                onClick={() => onRemoveAttachment(attachment.id)}
              >
                <X />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
        ) : (
          <Attachment
            key={attachment.id}
            orientation="horizontal"
            size="sm"
            state={attachment.error ? 'error' : 'done'}
          >
            <AttachmentMedia variant="icon">
              <AttachmentKindIcon kind={attachment.kind} />
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>{attachment.name}</AttachmentTitle>
              <AttachmentDescription>
                {attachment.error
                  ? t(attachmentErrorKey(attachment.error))
                  : `${attachmentKindLabel(attachment.name)} · ${formatBytes(attachment.size)}`}
              </AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction
                aria-label={t('chat.composer.removeFile', { name: attachment.name })}
                onClick={() => onRemoveAttachment(attachment.id)}
              >
                <X />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
        )
      )}
      {images.map((image, index) => (
        <Attachment key={`${image.mimeType}-${index}`} orientation="vertical" size="sm">
          <AttachmentMedia variant="image">
            <img src={`data:${image.mimeType};base64,${image.data}`} alt="" />
          </AttachmentMedia>
          <AttachmentActions>
            <AttachmentAction
              aria-label={t('chat.composer.removeImage')}
              onClick={() => onRemoveImage(index)}
            >
              <X />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
      ))}
    </InputGroupAddon>
  )
}

function AttachmentKindIcon({ kind }: { kind: ComposerAttachment['kind'] }): React.JSX.Element {
  if (kind === 'image') return <FileImage />
  if (kind === 'pdf') return <FileText />
  if (kind === 'text') return <FileCode2 />
  return <FileText />
}
