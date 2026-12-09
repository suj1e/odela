import { app, nativeImage, type NativeImage } from 'electron'
import { join } from 'node:path'

/** Packaged builds copy the app icons next to the app; dev builds read them from resources/. */
export function loadAppIcon(): NativeImage | null {
  const name = process.platform === 'win32' ? 'icon.ico' : 'icon-linux.png'
  const candidates = [
    join(process.resourcesPath, name),
    join(app.getAppPath(), 'resources', name),
    join(app.getAppPath(), 'resources', 'icon.png')
  ]
  for (const candidate of candidates) {
    const image = nativeImage.createFromPath(candidate)
    if (!image.isEmpty()) return image
  }
  return null
}
