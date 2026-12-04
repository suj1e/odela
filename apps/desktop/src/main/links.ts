import { shell, type BrowserWindow } from 'electron'

function openExternal(url: string): void {
  try {
    const target = new URL(url)
    if (target.protocol === 'http:' || target.protocol === 'https:') {
      void shell.openExternal(target.toString())
    }
  } catch {
    // Ignore malformed URLs instead of navigating the app shell.
  }
}

function withoutHash(url: string): string {
  return url.split('#', 1)[0]
}

export function installWindowLinks(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    const current = window.webContents.getURL()
    if (current && withoutHash(url) === withoutHash(current)) return
    event.preventDefault()
    openExternal(url)
  })
}
