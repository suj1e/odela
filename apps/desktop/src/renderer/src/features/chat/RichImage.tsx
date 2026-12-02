import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { InlineImage } from '@shared/protocol'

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
  const [open, setOpen] = useState(false)
  const alt = image.alt?.trim() || 'Generated image'

  useEffect(() => {
    if (!open) return
    const close = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])

  return (
    <>
      <button
        type="button"
        aria-label={`Open image: ${alt}`}
        className={
          compact
            ? 'block w-fit rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring'
            : 'block w-fit max-w-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring'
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
      </button>
      {open
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={alt}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-6"
              onClick={() => setOpen(false)}
            >
              <button
                type="button"
                aria-label="Close image"
                className="absolute top-4 right-4 flex size-9 items-center justify-center rounded-full bg-white/15 text-white outline-none hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white"
                onClick={() => setOpen(false)}
              >
                <X className="size-5" />
              </button>
              <img
                src={dataUrl(image)}
                alt={alt}
                className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain"
                onClick={(event) => event.stopPropagation()}
              />
            </div>,
            document.body
          )
        : null}
    </>
  )
}
