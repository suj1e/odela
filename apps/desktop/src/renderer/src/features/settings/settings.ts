export type UiFontChoice = 'geist' | 'inter' | 'noto' | 'system' | 'custom'
export type MonoFontChoice = 'geist' | 'system' | 'custom'
import { isDesktopLanguage, type DesktopLanguage } from '../../i18n/language'
import { DEFAULT_ACCENT, normalizeAccent } from './palette'
import { DEFAULT_REASONING_SHORTCUT, normalizeShortcut } from './shortcuts'

export type EmptySessionEffect = 'skip' | 'ripple' | 'none'

export interface DesktopSettings {
  language: DesktopLanguage
  harness: 'omp' | 'pi'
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
  islandSpacing: number
  sidebarIsland: boolean
}

export const DEFAULT_SETTINGS: DesktopSettings = {
  language: 'en',
  harness: 'omp',
  turnAlerts: true,
  approvalAlerts: true,
  groupResearch: false,
  reasoningShortcut: DEFAULT_REASONING_SHORTCUT,
  uiFont: 'geist',
  uiFontCustom: '',
  monoFont: 'geist',
  monoFontCustom: '',
  fontLigatures: true,
  emptySessionEffect: 'skip',
  accentColor: DEFAULT_ACCENT,
  islandSpacing: 1.2,
  sidebarIsland: false
}

export const SETTINGS_STORAGE_KEY = 'odela.settings'

const UI_FONTS: UiFontChoice[] = ['geist', 'inter', 'noto', 'system', 'custom']
const MONO_FONTS: MonoFontChoice[] = ['geist', 'system', 'custom']
const EMPTY_SESSION_EFFECTS: EmptySessionEffect[] = ['skip', 'ripple', 'none']

export function sanitizeFontName(value: unknown): string {
  if (typeof value !== 'string') return ''
  const cleaned = value
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)
  return cleaned
}

export function parseSettings(raw: string | null): DesktopSettings {
  if (!raw) return DEFAULT_SETTINGS

  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return DEFAULT_SETTINGS
    const record = value as Record<string, unknown>

    return {
      language: isDesktopLanguage(record.language) ? record.language : DEFAULT_SETTINGS.language,
      harness: record.harness === 'pi' ? 'pi' : DEFAULT_SETTINGS.harness,
      turnAlerts: booleanSetting(record.turnAlerts, DEFAULT_SETTINGS.turnAlerts),
      approvalAlerts: booleanSetting(record.approvalAlerts, DEFAULT_SETTINGS.approvalAlerts),
      groupResearch: booleanSetting(record.groupResearch, DEFAULT_SETTINGS.groupResearch),
      reasoningShortcut: normalizeShortcut(record.reasoningShortcut),
      uiFont:
        typeof record.uiFont === 'string' && UI_FONTS.includes(record.uiFont as UiFontChoice)
          ? (record.uiFont as UiFontChoice)
          : DEFAULT_SETTINGS.uiFont,
      uiFontCustom: sanitizeFontName(record.uiFontCustom),
      monoFont:
        typeof record.monoFont === 'string' && MONO_FONTS.includes(record.monoFont as MonoFontChoice)
          ? (record.monoFont as MonoFontChoice)
          : DEFAULT_SETTINGS.monoFont,
      monoFontCustom: sanitizeFontName(record.monoFontCustom),
      fontLigatures: booleanSetting(record.fontLigatures, DEFAULT_SETTINGS.fontLigatures),
      emptySessionEffect:
        typeof record.emptySessionEffect === 'string' &&
        EMPTY_SESSION_EFFECTS.includes(record.emptySessionEffect as EmptySessionEffect)
          ? (record.emptySessionEffect as EmptySessionEffect)
          : DEFAULT_SETTINGS.emptySessionEffect,
      accentColor: normalizeAccent(record.accentColor),
      islandSpacing: normalizeIslandSpacing(record.islandSpacing, DEFAULT_SETTINGS.islandSpacing),
      sidebarIsland: booleanSetting(record.sidebarIsland, DEFAULT_SETTINGS.sidebarIsland)
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function loadSettings(): DesktopSettings {
  return parseSettings(localStorage.getItem(SETTINGS_STORAGE_KEY))
}

function booleanSetting(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export const MIN_ISLAND_SPACING = 0.5
export const MAX_ISLAND_SPACING = 4

export function normalizeIslandSpacing(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(MAX_ISLAND_SPACING, Math.max(MIN_ISLAND_SPACING, Math.round(value * 10) / 10))
}
