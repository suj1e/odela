import { BrowserWindow } from 'electron'
import { join } from 'node:path'
import { loadAppIcon } from './app-icon'

export function createMainWindow(): BrowserWindow {
  const icon = process.platform === 'darwin' ? null : loadAppIcon()
  const hidden = isHiddenLaunch()
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 600,
    show: false,
    skipTaskbar: hidden,
    autoHideMenuBar: true,
    title: 'odela',
    backgroundColor: '#232323',
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.once('ready-to-show', () => {
    if (!hidden) window.show()
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault()
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void window.loadURL(devUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
  return window
}

export function isHiddenLaunch(): boolean {
  return (
    process.argv.includes('--hidden') ||
    process.env.ODELA_HIDDEN === '1' ||
    process.env.ODELA_SMOKE_HIDDEN === '1'
  )
}
