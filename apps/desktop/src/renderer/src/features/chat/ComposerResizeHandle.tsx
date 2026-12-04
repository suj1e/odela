import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

const MIN_HEIGHT = 112
const MAX_HEIGHT = 560

function clampHeight(value: number): number {
  const viewportMax = Math.min(MAX_HEIGHT, Math.round(window.innerHeight * 0.55))
  return Math.max(MIN_HEIGHT, Math.min(viewportMax, Math.round(value)))
}

export function ComposerResizeHandle({
  textareaRef,
  sessionId
}: {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  sessionId: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [height, setHeight] = useState<number | null>(null)
  const drag = useRef<{ startY: number; startHeight: number } | null>(null)
  const cleanup = useRef<() => void>(() => {})

  const applyHeight = (next: number | null): void => {
    const textarea = textareaRef.current
    const composer = textarea?.closest<HTMLElement>('[data-slot="input-group"]') ?? textarea
    if (!composer) return
    if (next === null) {
      composer.style.removeProperty('height')
      if (textarea) {
        textarea.style.removeProperty('field-sizing')
        textarea.style.removeProperty('overflow-y')
      }
      setHeight(null)
      return
    }
    composer.style.height = `${next}px`
    if (textarea) {
      textarea.style.setProperty('field-sizing', 'fixed')
      textarea.style.overflowY = 'auto'
    }
    setHeight(next)
  }

  useEffect(() => {
    applyHeight(null)
  }, [sessionId])

  const end = useCallback((): void => {
    drag.current = null
    cleanup.current()
    cleanup.current = () => {}
  }, [])

  useEffect(() => () => cleanup.current(), [])

  function start(event: React.PointerEvent<HTMLDivElement>): void {
    const textarea = textareaRef.current
    if (!textarea) return
    event.preventDefault()
    drag.current = {
      startY: event.clientY,
      startHeight: (textarea.closest<HTMLElement>('[data-slot="input-group"]') ?? textarea).getBoundingClientRect().height
    }
    const move = (next: PointerEvent): void => {
      if (!drag.current) return
      next.preventDefault()
      applyHeight(
        clampHeight(drag.current.startHeight + (drag.current.startY - next.clientY))
      )
    }
    const stop = (): void => end()
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop, { once: true })
    window.addEventListener('pointercancel', stop, { once: true })
    cleanup.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
  }

  function keyboard(event: React.KeyboardEvent<HTMLDivElement>): void {
    const current = height ?? textareaRef.current?.getBoundingClientRect().height ?? MIN_HEIGHT
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      applyHeight(clampHeight(current + 16))
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      applyHeight(clampHeight(current - 16))
    } else if (event.key === 'Home' || event.key === 'Enter') {
      event.preventDefault()
      applyHeight(null)
    }
  }

  const max = Math.min(MAX_HEIGHT, Math.round(window.innerHeight * 0.55))

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t('chat.composer.resizeHandle')}
      aria-valuemin={MIN_HEIGHT}
      aria-valuemax={max}
      aria-valuenow={height ?? undefined}
      tabIndex={0}
      className="absolute inset-x-6 top-0 z-10 flex h-2 -translate-y-1/2 cursor-row-resize touch-none items-center justify-center select-none focus-visible:outline-none"
      onPointerDown={start}
      onDoubleClick={() => applyHeight(null)}
      onKeyDown={keyboard}
    >
      <span className="h-0.5 w-8 rounded-full bg-border/80 opacity-0 transition-opacity group-hover/composer:opacity-100 group-focus-within/composer:opacity-100" />
    </div>
  )
}
