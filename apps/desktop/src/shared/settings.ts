export const SETTINGS_VERSION = 1

export const DEFAULT_ACCENT = '#14b8a6'

export type UiFontChoice = 'geist' | 'inter' | 'noto' | 'system' | 'custom'
export type MonoFontChoice = 'geist' | 'system' | 'custom'
export type DesktopLanguage = 'zh-CN' | 'en'
export type EmptySessionEffect = 'skip' | 'none'
export type BackgroundMode = 'native' | 'ambient' | 'image'
export type BackgroundPreset = 'frosted' | 'cinematic' | 'airy'
export type BackgroundFocal = 'center' | 'top' | 'bottom'

export interface BackgroundImage {
  id: string
  file: string
  fit: 'cover' | 'contain'
  focal: BackgroundFocal
}

export interface BackgroundSettings {
  mode: BackgroundMode
  preset: BackgroundPreset
  ambientId: string | null
  image: BackgroundImage | null
  scrim: number
  blur: number
  surfaceOpacity: number
}

export interface DesktopSettings {
  language: DesktopLanguage
  harness: 'pi'
  turnAlerts: boolean
  approvalAlerts: boolean
  groupResearch: boolean
  reasoningShortcut: string
  uiFont: UiFontChoice
  uiFontCustom: string
  monoFont: MonoFontChoice
  monoFontCustom: string
  fontLigatures: boolean
  emptySessionEffect: EmptySessionEffect
  accentColor: string
  background: BackgroundSettings
  projectOrder: string[]
  pinnedProjects: string[]
}

const LANGUAGES: DesktopLanguage[] = ['zh-CN', 'en']
const UI_FONTS: UiFontChoice[] = ['geist', 'inter', 'noto', 'system', 'custom']
const MONO_FONTS: MonoFontChoice[] = ['geist', 'system', 'custom']
const EMPTY_SESSION_EFFECTS: EmptySessionEffect[] = ['skip', 'none']
const BACKGROUND_MODES: BackgroundMode[] = ['native', 'ambient', 'image']
const BACKGROUND_PRESETS: BackgroundPreset[] = ['frosted', 'cinematic', 'airy']
const BACKGROUND_FOCALS: BackgroundFocal[] = ['center', 'top', 'bottom']
const DEFAULT_BACKGROUND: BackgroundSettings = {
  mode: 'native',
  preset: 'frosted',
  ambientId: null,
  image: null,
  scrim: 24,
  blur: 28,
  surfaceOpacity: 66
}
const REASONING_SHORTCUTS = new Set([
  'Shift+Tab',
  'Mod+Shift+.',
  'Mod+Shift+]',
  'none'
])
const HEX_PATTERN = /^#[0-9a-f]{6}$/i

export const DEFAULT_SETTINGS: DesktopSettings = {
  language: 'en',
  harness: 'pi',
  turnAlerts: true,
  approvalAlerts: true,
  groupResearch: true,
  reasoningShortcut: 'Shift+Tab',
  uiFont: 'geist',
  uiFontCustom: '',
  monoFont: 'geist',
  monoFontCustom: '',
  fontLigatures: true,
  emptySessionEffect: 'skip',
  accentColor: DEFAULT_ACCENT,
  background: DEFAULT_BACKGROUND,
  projectOrder: [],
  pinnedProjects: []
}

export const SETTINGS_IPC = {
  get: 'settings:get',
  update: 'settings:update'
} as const

export interface SettingsApi {
  get: () => Promise<DesktopSettings>
  update: (patch: Partial<DesktopSettings>) => Promise<DesktopSettings>
}

export function sanitizeFontName(value: unknown): string {
  if (typeof value !== 'string') return ''
  const cleaned = value
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)
  return cleaned
}

export function normalizeAccent(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_ACCENT
  const candidate = value.trim().startsWith('#') ? value.trim() : `#${value.trim()}`
  return HEX_PATTERN.test(candidate) ? candidate.toLowerCase() : DEFAULT_ACCENT
}

export function parseSettings(raw: string | null): DesktopSettings {
  if (!raw) return DEFAULT_SETTINGS

  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return DEFAULT_SETTINGS
    const record = value as Record<string, unknown>

    return {
      language: isOneOf(record.language, LANGUAGES)
        ? record.language
        : DEFAULT_SETTINGS.language,
      harness: 'pi',
      turnAlerts: booleanSetting(record.turnAlerts, DEFAULT_SETTINGS.turnAlerts),
      approvalAlerts: booleanSetting(record.approvalAlerts, DEFAULT_SETTINGS.approvalAlerts),
      groupResearch: booleanSetting(record.groupResearch, DEFAULT_SETTINGS.groupResearch),
      reasoningShortcut:
        typeof record.reasoningShortcut === 'string' &&
        REASONING_SHORTCUTS.has(record.reasoningShortcut)
          ? record.reasoningShortcut
          : DEFAULT_SETTINGS.reasoningShortcut,
      uiFont: isOneOf(record.uiFont, UI_FONTS) ? record.uiFont : DEFAULT_SETTINGS.uiFont,
      uiFontCustom: sanitizeFontName(record.uiFontCustom),
      monoFont: isOneOf(record.monoFont, MONO_FONTS)
        ? record.monoFont
        : DEFAULT_SETTINGS.monoFont,
      monoFontCustom: sanitizeFontName(record.monoFontCustom),
      fontLigatures: booleanSetting(record.fontLigatures, DEFAULT_SETTINGS.fontLigatures),
      emptySessionEffect: isOneOf(record.emptySessionEffect, EMPTY_SESSION_EFFECTS)
        ? record.emptySessionEffect
        : DEFAULT_SETTINGS.emptySessionEffect,
      accentColor: normalizeAccent(record.accentColor),
      background: parseBackground(record.background),
      projectOrder: stringList(record.projectOrder),
      pinnedProjects: stringList(record.pinnedProjects)
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

function parseBackground(value: unknown): BackgroundSettings {
  const record =
    value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const image = parseBackgroundImage(record.image)
  const mode = isOneOf(record.mode, BACKGROUND_MODES) ? record.mode : DEFAULT_BACKGROUND.mode
  return {
    mode: mode === 'image' && !image ? 'native' : mode,
    preset: isOneOf(record.preset, BACKGROUND_PRESETS)
      ? record.preset
      : DEFAULT_BACKGROUND.preset,
    ambientId:
      typeof record.ambientId === 'string' && /^[a-z0-9-]{1,64}$/i.test(record.ambientId)
        ? record.ambientId
        : null,
    image,
    scrim: numberSetting(record.scrim, DEFAULT_BACKGROUND.scrim, 0, 70),
    blur: numberSetting(record.blur, DEFAULT_BACKGROUND.blur, 0, 40),
    surfaceOpacity: numberSetting(
      record.surfaceOpacity,
      DEFAULT_BACKGROUND.surfaceOpacity,
      0,
      100
    )
  }
}

function parseBackgroundImage(value: unknown): BackgroundImage | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !/^bg_[a-z0-9-]{1,64}$/i.test(record.id)) return null
  if (typeof record.file !== 'string' || !/^[a-z0-9._-]{1,128}$/i.test(record.file)) return null
  if (record.file.includes('..')) return null
  return {
    id: record.id,
    file: record.file,
    fit: record.fit === 'contain' ? 'contain' : 'cover',
    focal: isOneOf(record.focal, BACKGROUND_FOCALS) ? record.focal : 'center'
  }
}

function numberSetting(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

function isOneOf<T extends string>(value: unknown, values: T[]): value is T {
  return typeof value === 'string' && values.includes(value as T)
}

function booleanSetting(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const key = item.trim()
    if (key.length === 0 || key.length > 1024) continue
    if (!result.includes(key)) result.push(key)
    if (result.length >= 500) break
  }
  return result
}
