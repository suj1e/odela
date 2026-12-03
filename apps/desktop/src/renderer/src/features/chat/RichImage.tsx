import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { InlineImage } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'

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
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
      triggerRef.current?.focus()
    }
  }, [open])

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        aria-label={t('chat.image.view', { alt })}
        aria-haspopup="dialog"
        className={
          compact
            ? 'h-auto w-fit rounded-lg p-0 hover:bg-transparent'
            : 'h-auto w-fit max-w-full rounded-xl p-0 hover:bg-transparent'
        }
        onClick={() => setOpen(true)}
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
      {open
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={alt}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-6"
              onClick={() => setOpen(false)}
            >
              <img
                src={dataUrl(image)}
                alt={alt}
                className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain"
                onClick={(event) => event.stopPropagation()}
              />
              <Hint label={t('chat.image.close')}>
                <Button
                  ref={closeRef}
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('chat.image.close')}
                  className="absolute top-12 right-4 z-10 size-10 rounded-full bg-white/15 text-white hover:bg-white/25 hover:text-white"
                  onClick={() => setOpen(false)}
                >
                  <X className="size-5" />
                </Button>
              </Hint>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
