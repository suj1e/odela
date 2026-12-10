import type { BackgroundImage, DesktopSettings } from './settings'

export const BACKGROUND_IPC = {
  choose: 'background:choose',
  remove: 'background:remove',
  reset: 'background:reset'
} as const

export interface BackgroundApi {
  choose: () => Promise<DesktopSettings | null>
  remove: () => Promise<DesktopSettings>
  reset: () => Promise<DesktopSettings>
}

export function backgroundImageUrl(image: BackgroundImage): string {
  return `odela-background://${encodeURIComponent(image.id)}/${encodeURIComponent(image.file)}`
}
