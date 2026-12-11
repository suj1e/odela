import { nativeImage, nativeTheme } from 'electron'
import type { BackgroundService } from './backgrounds/service'
import type { SettingsStore } from './settings/store'

export const WINDOW_SYMBOL = { light: '#3f3b33', dark: '#f2efe8' } as const

/**
 * Native WCO symbols cannot sample the composited glass. Use the image's
 * top-right luminance as a practical contrast signal; theme is the fallback.
 */
export async function overlaySymbolColor(
  store: SettingsStore | null,
  backgrounds: BackgroundService | null
): Promise<string> {
  const fallback = nativeTheme.shouldUseDarkColors ? WINDOW_SYMBOL.dark : WINDOW_SYMBOL.light
  try {
    const settings = await store?.get()
    const image = settings?.background.mode === 'image' ? settings.background.image : null
    const path = image ? backgrounds?.imagePath(image) : null
    if (!path) return fallback
    const source = nativeImage.createFromPath(path)
    if (source.isEmpty()) return fallback
    const sample = source.resize({ width: 64, height: 64, quality: 'good' })
    const { width, height } = sample.getSize()
    const bitmap = sample.toBitmap()
    const xStart = Math.floor(width * 0.62)
    let total = 0
    let count = 0
    for (let y = 0; y < Math.max(1, Math.floor(height * 0.28)); y += 1) {
      for (let x = xStart; x < width; x += 1) {
        const offset = (y * width + x) * 4
        total += bitmap[offset] + bitmap[offset + 1] + bitmap[offset + 2]
        count += 1
      }
    }
    if (count === 0) return fallback
    const luminance = total / (count * 3) / 255
    return luminance > 0.58 ? WINDOW_SYMBOL.light : WINDOW_SYMBOL.dark
  } catch {
    return fallback
  }
}
