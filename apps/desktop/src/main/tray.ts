import { app, Menu, nativeImage, Tray } from 'electron'
import { join } from 'node:path'
import { mainT } from './i18n'

export interface TrayHandlers {
  show: () => void
  newSession: () => void
  settings: () => void
}

let tray: Tray | null = null
let currentHandlers: TrayHandlers | null = null

function iconPath(): string {
  const name = process.platform === 'win32' ? 'icon.ico' : 'icon-linux.png'
  const candidates = [
    join(process.resourcesPath, name),
    join(app.getAppPath(), 'resources', name),
    join(app.getAppPath(), 'resources', 'icon.png')
  ]
  for (const candidate of candidates) {
    const image = nativeImage.createFromPath(candidate)
    if (!image.isEmpty()) return candidate
  }
  return candidates[candidates.length - 1]
}

function buildMenu(handlers: TrayHandlers): Menu {
  return Menu.buildFromTemplate([
    { label: mainT('tray.show'), click: handlers.show },
    { label: mainT('tray.newSession'), click: handlers.newSession },
    { label: mainT('tray.settings'), click: handlers.settings },
    { type: 'separator' },
    { label: mainT('tray.quit'), click: () => app.quit() }
  ])
}

export function installTray(handlers: TrayHandlers): Tray | null {
  if (process.platform === 'darwin') return null
  currentHandlers = handlers
  const image = nativeImage.createFromPath(iconPath())
  if (image.isEmpty()) return null
  tray = new Tray(image)
  tray.setToolTip(mainT('tray.tooltip'))
  tray.setContextMenu(buildMenu(handlers))
  tray.on('click', handlers.show)
  return tray
}

export function refreshTray(): void {
  if (!tray || !currentHandlers) return
  tray.setToolTip(mainT('tray.tooltip'))
  tray.setContextMenu(buildMenu(currentHandlers))
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
  currentHandlers = null
}
