import { useCallback, useEffect, useRef, useState } from 'react'

export type StepCollapseStatus = 'running' | 'error' | undefined

export interface StepCollapseInteractionProps {
  onPointerEnter: () => void
  onPointerLeave: () => void
  onFocus: () => void
  onBlur: () => void
  onPointerUp: () => void
  onKeyUp: () => void
}

const AUTO_COLLAPSE_DELAY_MS = 2000

/**
 * Failed steps stay open long enough to read the error, then fold their detail
 * while the failed summary stays visible. Running steps open, completed steps
 * collapse, and any explicit user toggle wins over the automatic behavior.
 */
export function useStepCollapse(
  status: StepCollapseStatus,
  delay = AUTO_COLLAPSE_DELAY_MS
): {
  open: boolean
  onOpenChange: (open: boolean) => void
  interactionProps: StepCollapseInteractionProps
} {
  const [open, setOpen] = useState(status === 'running')
  const [paused, setPaused] = useState(false)
  const manual = useRef(false)
  const hovering = useRef(false)
  const focused = useRef(false)
  const selecting = useRef(false)
  const timer = useRef<number | null>(null)

  const clearTimer = useCallback((): void => {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    timer.current = null
  }, [])

  const syncPaused = useCallback((): void => {
    setPaused(hovering.current || focused.current || selecting.current)
  }, [])

  useEffect(() => {
    if (status === 'running') {
      manual.current = false
      setOpen(true)
      return
    }
    if (status === undefined) setOpen(false)
  }, [status])

  useEffect(() => {
    clearTimer()
    if (status !== 'error' || !open || manual.current || paused) return
    timer.current = window.setTimeout(() => {
      timer.current = null
      setOpen(false)
    }, delay)
    return clearTimer
  }, [clearTimer, delay, open, paused, status])

  useEffect(() => clearTimer, [clearTimer])

  return {
    open,
    onOpenChange: (next) => {
      manual.current = true
      setOpen(next)
    },
    interactionProps: {
      onPointerEnter: () => {
        hovering.current = true
        syncPaused()
      },
      onPointerLeave: () => {
        hovering.current = false
        syncPaused()
      },
      onFocus: () => {
        focused.current = true
        syncPaused()
      },
      onBlur: () => {
        focused.current = false
        syncPaused()
      },
      onPointerUp: () => {
        selecting.current = Boolean(window.getSelection()?.toString())
        syncPaused()
      },
      onKeyUp: () => {
        selecting.current = Boolean(window.getSelection()?.toString())
        syncPaused()
      }
    }
  }
}
