import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import type { InlineImage } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

const dataUrl = (image: InlineImage): string =>
  image.data.startsWith('data:') ? image.data : `data:${image.mimeType};base64,${image.data}`

/** Inline assistant/tool image with an accessible full-screen viewer. */
export function RichImage({
  image,
  compact = false
}: {
  image: InlineImage
  compact?: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  const alt = image.alt?.trim() || t('chat.image.generatedAlt')
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={t('chat.image.view', { alt })}
          aria-haspopup="dialog"
          className={
            compact
              ? 'h-auto w-fit rounded-lg p-0 hover:bg-transparent'
              : 'h-auto w-fit max-w-full rounded-xl p-0 hover:bg-transparent'
          }
        >
          <img
            src={dataUrl(image)}
            alt={alt}
            loading="lazy"
            className={
              compact
                ? 'max-h-64 max-w-full rounded-lg border border-border object-contain'
                : 'max-h-[420px] max-w-full rounded-xl border border-border object-contain'
            }
          />
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="inset-0 top-0 left-0 z-[100] flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 items-center justify-center gap-0 rounded-none border-0 bg-black/90 p-6 shadow-none sm:max-w-none"
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false)
        }}
      >
        <DialogTitle className="sr-only">{alt}</DialogTitle>
        <img
          src={dataUrl(image)}
          alt={alt}
          className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain"
          onClick={(event) => event.stopPropagation()}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('chat.image.close')}
          className="absolute top-12 right-4 z-10 size-10 rounded-full bg-white/15 text-white hover:bg-white/25 hover:text-white"
          onClick={() => setOpen(false)}
        >
          <X className="size-5" />
        </Button>
      </DialogContent>
    </Dialog>
  )
}
