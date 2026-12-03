import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from 'cn'

const MIN_THUMB_HEIGHT = 36
const HIDE_DELAY_MS = 900

type DragState = {
  pointerId: number
  startY: number
  startScrollTop: number
  maxThumbTop: number
  maxScroll: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function ChatScrollbar({
  viewportRef
}: {
  viewportRef: React.RefObject<HTMLDivElement | null>
}): React.JSX.Element {
  const trackRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef<number | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const hoveringRef = useRef(false)
  const scrollableRef = useRef(false)
  const revealedRef = useRef(false)
  const [scrollable, setScrollable] = useState(false)
  const [visible, setVisible] = useState(false)
  const [dragging, setDragging] = useState(false)

  const clearHideTimer = useCallback((): void => {
    if (hideTimer.current === null) return
    window.clearTimeout(hideTimer.current)
    hideTimer.current = null
  }, [])

  const scheduleHide = useCallback((delay = HIDE_DELAY_MS): void => {
    clearHideTimer()
    hideTimer.current = window.setTimeout(() => {
      if (!hoveringRef.current && !dragRef.current) setVisible(false)
    }, delay)
  }, [clearHideTimer])

  const show = useCallback((delay = HIDE_DELAY_MS): void => {
    clearHideTimer()
    setVisible(true)
    scheduleHide(delay)
  }, [clearHideTimer, scheduleHide])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    let frame = 0
    const sync = (): void => {
      frame = 0
      const track = trackRef.current
      const thumb = thumbRef.current
      if (!track || !thumb) return

      const maxScroll = viewport.scrollHeight - viewport.clientHeight
      const nextScrollable = maxScroll > 1
      if (nextScrollable !== scrollableRef.current) {
        scrollableRef.current = nextScrollable
        setScrollable(nextScrollable)
        if (!nextScrollable) setVisible(false)
        if (nextScrollable && !revealedRef.current) {
          revealedRef.current = true
          show(1200)
        }
      }
      if (!nextScrollable) return

      const trackHeight = track.clientHeight
      if (trackHeight <= 0) return
      // Standard scrollbar UX: the thumb shows how much of the content fits in
      // view. Keep only a floor so it never becomes too small to grab.
      const thumbHeight = Math.min(
        trackHeight,
        Math.max(
          MIN_THUMB_HEIGHT,
          Math.round((trackHeight * viewport.clientHeight) / viewport.scrollHeight)
        )
      )
      const maxThumbTop = Math.max(0, trackHeight - thumbHeight)
      const top = maxScroll > 0 ? (viewport.scrollTop / maxScroll) * maxThumbTop : 0

      thumb.style.height = `${thumbHeight}px`
      thumb.style.transform = `translateY(${top}px)`
    }

    const scheduleSync = (): void => {
      if (frame) return
      frame = window.requestAnimationFrame(sync)
    }

    const onScroll = (): void => {
      show()
      scheduleSync()
    }

    let lastPointerMove = 0
    const onPointerMove = (event: PointerEvent): void => {
      if (!scrollableRef.current || event.timeStamp - lastPointerMove < 120) return
      lastPointerMove = event.timeStamp
      show(700)
    }

    viewport.addEventListener('scroll', onScroll, { passive: true })
    viewport.addEventListener('pointermove', onPointerMove)
    const resizeObserver = new ResizeObserver(scheduleSync)
    resizeObserver.observe(viewport)
    if (viewport.firstElementChild) resizeObserver.observe(viewport.firstElementChild)
    sync()

    return () => {
      viewport.removeEventListener('scroll', onScroll)
      viewport.removeEventListener('pointermove', onPointerMove)
      resizeObserver.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
      clearHideTimer()
    }
  }, [clearHideTimer, show, viewportRef])

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
    const viewport = viewportRef.current
    const track = trackRef.current
    const thumb = thumbRef.current
    if (!viewport || !track || !thumb) return

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScrollTop: viewport.scrollTop,
      maxThumbTop: Math.max(1, track.clientHeight - thumb.getBoundingClientRect().height),
      maxScroll: Math.max(1, viewport.scrollHeight - viewport.clientHeight)
    }
    setDragging(true)
    clearHideTimer()
    setVisible(true)
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current
    const viewport = viewportRef.current
    if (!drag || !viewport || drag.pointerId !== event.pointerId) return

    event.preventDefault()
    const delta = (event.clientY - drag.startY) / drag.maxThumbTop
    viewport.scrollTop = clamp(drag.startScrollTop + delta * drag.maxScroll, 0, drag.maxScroll)
  }

  function endDrag(event: React.PointerEvent<HTMLDivElement>): void {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    scheduleHide()
  }

  return (
    <div
      data-slot="chat-scrollbar"
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-y-2 end-0.5 z-20 w-2.5 transition-opacity duration-200 motion-reduce:transition-none',
        visible && scrollable ? 'pointer-events-auto opacity-100' : 'opacity-0'
      )}
      onPointerEnter={() => {
        hoveringRef.current = true
        show()
      }}
      onPointerLeave={() => {
        hoveringRef.current = false
        scheduleHide(300)
      }}
    >
      <div ref={trackRef} className="relative h-full w-full">
        <div
          ref={thumbRef}
          data-slot="chat-scrollbar-thumb"
          className={cn(
            'absolute inset-x-0 mx-auto w-1.5 rounded-full bg-foreground/25 transition-[width,background-color] duration-150 motion-reduce:transition-none',
            dragging
              ? 'w-2 cursor-grabbing bg-foreground/45'
              : 'cursor-grab hover:w-2 hover:bg-foreground/40'
          )}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />
      </div>
    </div>
  )
}
