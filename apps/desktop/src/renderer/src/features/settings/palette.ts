export const DEFAULT_ACCENT = '#14b8a6'

export const ACCENT_PRESETS = [
  { id: 'mint', name: '薄荷', color: '#14b8a6' },
  { id: 'ocean', name: '海蓝', color: '#2563eb' },
  { id: 'violet', name: '紫罗兰', color: '#7c3aed' },
  { id: 'amber', name: '琥珀', color: '#d97706' },
  { id: 'coral', name: '珊瑚', color: '#e11d48' }
] as const

export interface ResolvedPalette {
  brand1: string
  brand2: string
  soft: string
  strong: string
  contrast: string
  brand1Hex: number
  brand2Hex: number
  glyph: [number, number, number, number, number]
  lit: number
  aura: [number, number, number]
  stone: {
    core: number
    glow: number
    splash: number
    ring: number
  }
  ripple: number
}

const HEX_PATTERN = /^#[0-9a-f]{6}$/i

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function normalizeHex(value: string): string {
  return value.startsWith('#') ? value : `#${value}`
}

export function normalizeAccent(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_ACCENT
  const candidate = normalizeHex(value.trim())
  return HEX_PATTERN.test(candidate) ? candidate.toLowerCase() : DEFAULT_ACCENT
}

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function rgbToHsl(red: number, green: number, blue: number): [number, number, number] {
  const r = red / 255
  const g = green / 255
  const b = blue / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  let hue = 0
  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6
    else if (max === g) hue = (b - r) / delta + 2
    else hue = (r - g) / delta + 4
    hue *= 60
    if (hue < 0) hue += 360
  }
  const lightness = (max + min) / 2
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))
  return [hue, saturation, lightness]
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360
  const s = clamp(saturation, 0, 1)
  const l = clamp(lightness, 0, 1)
  const chroma = (1 - Math.abs(2 * l - 1)) * s
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - chroma / 2
  let red = 0
  let green = 0
  let blue = 0
  if (h < 60) [red, green, blue] = [chroma, x, 0]
  else if (h < 120) [red, green, blue] = [x, chroma, 0]
  else if (h < 180) [red, green, blue] = [0, chroma, x]
  else if (h < 240) [red, green, blue] = [0, x, chroma]
  else if (h < 300) [red, green, blue] = [x, 0, chroma]
  else [red, green, blue] = [chroma, 0, x]
  const toHex = (channel: number): string =>
    Math.round((channel + m) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`
}

function luminance(hex: string): number {
  const [red, green, blue] = hexToRgb(hex).map((channel) => {
    const value = channel / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

function toNumber(hex: string): number {
  return parseInt(hex.slice(1), 16)
}

export function resolvePalette(accent: string, dark: boolean): ResolvedPalette {
  const normalized = normalizeAccent(accent)
  const [red, green, blue] = hexToRgb(normalized)
  const [hue, sourceSaturation] = rgbToHsl(red, green, blue)
  const saturation = clamp(sourceSaturation * 0.9, 0.34, 0.9)
  const secondaryHue = hue + 14

  const brand1 = dark
    ? hslToHex(hue, saturation, 0.72)
    : hslToHex(hue, saturation, 0.32)
  const brand2 = dark
    ? hslToHex(secondaryHue, saturation, 0.64)
    : hslToHex(secondaryHue, saturation, 0.43)
  const soft = dark
    ? hslToHex(hue, saturation * 0.5, 0.18)
    : hslToHex(hue, saturation * 0.65, 0.9)
  const strong = dark
    ? hslToHex(hue, saturation * 0.85, 0.84)
    : hslToHex(hue, saturation, 0.22)
  const contrast = luminance(brand1) > 0.55 ? '#111827' : '#ffffff'
  const glyphHex: [string, string, string, string, string] = dark
    ? [
        hslToHex(hue - 8, 0.35, 0.36),
        hslToHex(hue, 0.48, 0.52),
        hslToHex(secondaryHue, 0.42, 0.62),
        hslToHex(hue - 18, 0.3, 0.44),
        hslToHex(hue + 24, 0.38, 0.58)
      ]
    : [
        hslToHex(hue - 8, 0.4, 0.3),
        hslToHex(hue, 0.5, 0.4),
        hslToHex(secondaryHue, 0.45, 0.48),
        hslToHex(hue - 18, 0.32, 0.36),
        hslToHex(hue + 24, 0.42, 0.46)
      ]
  const glyph: [number, number, number, number, number] = [
    toNumber(glyphHex[0]),
    toNumber(glyphHex[1]),
    toNumber(glyphHex[2]),
    toNumber(glyphHex[3]),
    toNumber(glyphHex[4])
  ]

  return {
    brand1,
    brand2,
    soft,
    strong,
    contrast,
    brand1Hex: toNumber(brand1),
    brand2Hex: toNumber(brand2),
    glyph,
    lit: toNumber(dark ? hslToHex(hue, 0.7, 0.84) : hslToHex(hue, 0.75, 0.25)),
    aura: [
      toNumber(brand1),
      toNumber(brand2),
      toNumber(dark ? hslToHex(hue + 20, 0.45, 0.56) : hslToHex(hue + 20, 0.5, 0.44))
    ],
    stone: {
      core: dark ? 0xf4ffff : 0x0f2f5e,
      glow: toNumber(brand1),
      splash: toNumber(brand2),
      ring: toNumber(brand1)
    },
    ripple: toNumber(brand1)
  }
}

export function paletteVariables(accent: string): Record<string, string> {
  const light = resolvePalette(accent, false)
  const dark = resolvePalette(accent, true)
  return {
    '--brand-light-1': light.brand1,
    '--brand-light-2': light.brand2,
    '--brand-light-soft': light.soft,
    '--brand-light-strong': light.strong,
    '--brand-light-contrast': light.contrast,
    '--brand-dark-1': dark.brand1,
    '--brand-dark-2': dark.brand2,
    '--brand-dark-soft': dark.soft,
    '--brand-dark-strong': dark.strong,
    '--brand-dark-contrast': dark.contrast
  }
}

export function readAccentColor(): string {
  if (typeof document === 'undefined') return DEFAULT_ACCENT
  return normalizeAccent(document.documentElement.dataset.accentColor)
}
