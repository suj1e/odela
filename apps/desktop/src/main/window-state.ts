import { app, screen, type BrowserWindow, type Rectangle } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const DEFAULT_WIDTH = 1440
const DEFAULT_HEIGHT = 900
const MIN_WIDTH = 960
const MIN_HEIGHT = 640
const MIN_VISIBLE = 80

export interface SavedWindowState extends Rectangle {
  maximized: boolean
}

function stateFile(): string {
  return join(app.getPath('userData'), 'window-state.json')
}

function isVisible(bounds: Rectangle): boolean {
  return screen.getAllDisplays().some(({ workArea }) => {
    const overlapWidth =
      Math.min(bounds.x + bounds.width, workArea.x + workArea.width) -
      Math.max(bounds.x, workArea.x)
    const overlapHeight =
      Math.min(bounds.y + bounds.height, workArea.y + workArea.height) -
      Math.max(bounds.y, workArea.y)
    return overlapWidth >= MIN_VISIBLE && overlapHeight >= MIN_VISIBLE
  })
}

function sanitize(value: unknown): SavedWindowState | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const width = Number(record.width)
  const height = Number(record.height)
  const x = Number(record.x)
  const y = Number(record.y)
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null
  const bounds = {
    width: Math.min(10000, Math.max(MIN_WIDTH, Math.round(width))),
    height: Math.min(10000, Math.max(MIN_HEIGHT, Math.round(height))),
    x: Number.isFinite(x) ? Math.round(x) : 0,
    y: Number.isFinite(y) ? Math.round(y) : 0
  }
  return {
    ...bounds,
    maximized: record.maximized === true
  }
}

export function loadWindowState(): SavedWindowState | null {
  try {
    const parsed = sanitize(JSON.parse(readFileSync(stateFile(), 'utf8')))
    if (!parsed) return null
    return isVisible(parsed) ? parsed : null
  } catch {
    return null
  }
}

function save(window: BrowserWindow): void {
  if (window.isDestroyed()) return
  const bounds = window.getNormalBounds()
  const state: SavedWindowState = {
    width: Math.max(MIN_WIDTH, bounds.width),
    height: Math.max(MIN_HEIGHT, bounds.height),
    x: bounds.x,
    y: bounds.y,
    maximized: window.isMaximized()
  }
  try {
    mkdirSync(dirname(stateFile()), { recursive: true })
    writeFileSync(stateFile(), JSON.stringify(state))
  } catch {
    // Window geometry is best-effort; failing to persist must not block quit.
  }
}

export function trackWindowState(window: BrowserWindow): void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const schedule = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      save(window)
    }, 250)
  }

  window.on('resize', schedule)
  window.on('move', schedule)
  window.on('maximize', schedule)
  window.on('unmaximize', schedule)
  window.on('close', () => {
    if (timer) clearTimeout(timer)
    save(window)
  })
}

export const DEFAULT_WINDOW_BOUNDS = {
  width: DEFAULT_WIDTH,
  height: DEFAULT_HEIGHT
} as const
