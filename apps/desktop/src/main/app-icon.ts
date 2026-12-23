import { app, nativeImage, type NativeImage } from 'electron'
import { join } from 'node:path'

/** 沿用 main 分支旧图标资源：packaged 读 resourcesPath，dev 回退 resources/。 */
export function loadAppIcon(): NativeImage | null {
  const name = process.platform === 'win32' ? 'icon.ico' : 'icon-linux.png'
  const candidates = [
    join(process.resourcesPath, name),
    join(app.getAppPath(), 'resources', name),
    join(__dirname, '../../resources', name),
    join(app.getAppPath(), 'resources', 'icon.png'),
  ]
  for (const candidate of candidates) {
    const image = nativeImage.createFromPath(candidate)
    if (!image.isEmpty()) return image
  }
  return null
}

/** macOS 开发态 Dock 图标回退（打包态由 .app bundle 的 icon.icns 提供）。 */
export function applyDockIcon(): void {
  if (process.platform !== 'darwin') return
  const candidates = [
    join(app.getAppPath(), 'resources', 'icon-mac.png'),
    join(__dirname, '../../resources', 'icon-mac.png'),
    join(app.getAppPath(), 'resources', 'icon.png'),
  ]
  for (const candidate of candidates) {
    const image = nativeImage.createFromPath(candidate)
    if (!image.isEmpty()) {
      app.dock?.setIcon(image)
      return
    }
  }
}
