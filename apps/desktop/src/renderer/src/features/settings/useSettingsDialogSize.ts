import { useCallback, useEffect, useState } from 'react'

const STORAGE_KEY = 'odela.settingsDialog'
export const DEFAULT_SETTINGS_DIALOG_SIZE = { width: 820, height: 660 }
const MIN_WIDTH = 720
const MIN_HEIGHT = 520
const VIEWPORT_MARGIN = 16

export interface SettingsDialogSize {
  width: number
  height: number
}

interface DialogCenter {
  x: number
  y: number
}

function viewportMax(): SettingsDialogSize {
  return {
    width: Math.max(320, window.innerWidth - VIEWPORT_MARGIN * 2),
    height: Math.max(320, window.innerHeight - VIEWPORT_MARGIN * 2)
  }
}

function clampSize(width: number, height: number): SettingsDialogSize {
  const max = viewportMax()
  return {
    width: Math.min(Math.max(width, Math.min(MIN_WIDTH, max.width)), max.width),
    height: Math.min(Math.max(height, Math.min(MIN_HEIGHT, max.height)), max.height)
  }
}

function loadSize(): SettingsDialogSize {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<SettingsDialogSize> | null
    if (
      raw &&
      typeof raw.width === 'number' &&
      typeof raw.height === 'number' &&
      Number.isFinite(raw.width) &&
      Number.isFinite(raw.height)
    ) {
      return clampSize(raw.width, raw.height)
    }
  } catch {
    // Fall through to the default size.
  }
  return clampSize(DEFAULT_SETTINGS_DIALOG_SIZE.width, DEFAULT_SETTINGS_DIALOG_SIZE.height)
}

function saveSize(size: SettingsDialogSize): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(size))
}

export function useSettingsDialogSize(open: boolean): {
  size: SettingsDialogSize
  center: DialogCenter | null
  startResize: (event: React.PointerEvent<HTMLElement>) => void
  reset: () => void
  resizeByKey: (event: React.KeyboardEvent<HTMLElement>) => void
} {
  const [size, setSize] = useState<SettingsDialogSize>(loadSize)
  const [center, setCenter] = useState<DialogCenter | null>(null)

  useEffect(() => {
    if (open) setCenter(null)
  }, [open])

  useEffect(() => {
    const onWindowResize = (): void => {
      setSize((current) => clampSize(current.width, current.height))
      setCenter(null)
    }
    window.addEventListener('resize', onWindowResize)
    return () => window.removeEventListener('resize', onWindowResize)
  }, [])

  const startResize = useCallback((event: React.PointerEvent<HTMLElement>): void => {
    event.preventDefault()
    const dialog = event.currentTarget.closest<HTMLElement>('[role="dialog"]')
    if (!dialog) return
    const rect = dialog.getBoundingClientRect()
    const start = {
      x: event.clientX,
      y: event.clientY,
      width: rect.width,
      height: rect.height,
      centerX: rect.left + rect.width / 2,
      centerY: rect.top + rect.height / 2
    }
    setCenter({ x: start.centerX, y: start.centerY })
    let latest: SettingsDialogSize | null = null

    const onMove = (move: PointerEvent): void => {
      const next = clampSize(
        start.width + move.clientX - start.x,
        start.height + move.clientY - start.y
      )
      latest = next
      setSize(next)
      setCenter({
        x: start.centerX + (next.width - start.width) / 2,
        y: start.centerY + (next.height - start.height) / 2
      })
    }

    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      if (latest) saveSize(latest)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }, [])

  const reset = useCallback((): void => {
    const next = clampSize(DEFAULT_SETTINGS_DIALOG_SIZE.width, DEFAULT_SETTINGS_DIALOG_SIZE.height)
    setSize(next)
    setCenter(null)
    saveSize(next)
  }, [])

  const resizeByKey = useCallback(
    (event: React.KeyboardEvent<HTMLElement>): void => {
      const step = event.shiftKey ? 32 : 8
      let dx = 0
      let dy = 0
      if (event.key === 'ArrowLeft') dx = -step
      else if (event.key === 'ArrowRight') dx = step
      else if (event.key === 'ArrowUp') dy = -step
      else if (event.key === 'ArrowDown') dy = step
      else return

      event.preventDefault()
      const dialog = event.currentTarget.closest<HTMLElement>('[role="dialog"]')
      const rect = dialog?.getBoundingClientRect()
      if (!rect) return
      const next = clampSize(size.width + dx, size.height + dy)
      const nextCenter = center
        ? {
            x: center.x + (next.width - size.width) / 2,
            y: center.y + (next.height - size.height) / 2
          }
        : {
            x: rect.left + rect.width / 2 + (next.width - rect.width) / 2,
            y: rect.top + rect.height / 2 + (next.height - rect.height) / 2
          }
      setSize(next)
      setCenter(nextCenter)
      saveSize(next)
    },
    [center, size.height, size.width]
  )

  return { size, center, startResize, reset, resizeByKey }
}
