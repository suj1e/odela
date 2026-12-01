import type { DesktopSettings } from './settings'
import { normalizeAccent, paletteVariables } from './palette'
import { sanitizeFontName } from './settings'

const SYSTEM_UI =
  "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif"

const SYSTEM_MONO =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace"

function uiStack(settings: DesktopSettings): string {
  switch (settings.uiFont) {
    case 'geist':
      return `'Geist', 'Noto Sans SC', ${SYSTEM_UI}`
    case 'inter':
      return `'Inter', 'Noto Sans SC', ${SYSTEM_UI}`
    case 'noto':
      return `'Noto Sans SC', ${SYSTEM_UI}`
    case 'custom': {
      const name = sanitizeFontName(settings.uiFontCustom)
      return name ? `"${name}", 'Noto Sans SC', ${SYSTEM_UI}` : SYSTEM_UI
    }
    default:
      return SYSTEM_UI
  }
}

function monoStack(settings: DesktopSettings): string {
  switch (settings.monoFont) {
    case 'geist':
      return `'Geist Mono', 'Noto Sans SC', ${SYSTEM_MONO}`
    case 'custom': {
      const name = sanitizeFontName(settings.monoFontCustom)
      return name ? `"${name}", 'Noto Sans SC', ${SYSTEM_MONO}` : SYSTEM_MONO
    }
    default:
      return SYSTEM_MONO
  }
}

export function applyAppearance(settings: DesktopSettings): void {
  const root = document.documentElement
  root.style.setProperty('--font-ui', uiStack(settings))
  root.style.setProperty('--font-code', monoStack(settings))
  root.dataset.fontLigatures = settings.fontLigatures ? 'on' : 'off'
  root.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false'
  root.dataset.density = settings.compact ? 'compact' : 'comfortable'
  root.dataset.emptySessionEffect = settings.emptySessionEffect
  const accent = normalizeAccent(settings.accentColor)
  root.dataset.accentColor = accent
  for (const [key, value] of Object.entries(paletteVariables(accent))) {
    root.style.setProperty(key, value)
  }
}

export function fontAvailable(name: string): boolean {
  const clean = sanitizeFontName(name)
  if (!clean) return false
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return false
  const probe = 'BESbswy0123456789'
  context.font = `72px "${clean}", monospace`
  const custom = context.measureText(probe).width
  context.font = '72px "__odela_missing_font__", monospace'
  const missing = context.measureText(probe).width
  return Math.abs(custom - missing) > 0.1
}
