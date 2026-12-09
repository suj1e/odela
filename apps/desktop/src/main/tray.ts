import { app, Menu, Tray } from 'electron'
import { loadAppIcon } from './app-icon'
import { mainT } from './i18n'

export interface TrayHandlers {
  show: () => void
  newSession: () => void
  settings: () => void
}

let tray: Tray | null = null
let currentHandlers: TrayHandlers | null = null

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
  const image = loadAppIcon()
  if (!image) return null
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
