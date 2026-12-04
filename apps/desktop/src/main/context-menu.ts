import { clipboard, Menu, shell, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { mainT } from './i18n'

function openExternal(url: string): void {
  try {
    const target = new URL(url)
    if (target.protocol === 'http:' || target.protocol === 'https:') {
      void shell.openExternal(target.toString())
    }
  } catch {
    // Ignore malformed links from remote content.
  }
}

export function installContextMenu(window: BrowserWindow): void {
  window.webContents.on('context-menu', (_event, params) => {
    const items: MenuItemConstructorOptions[] = []
    const link = params.linkURL

    if (link) {
      items.push(
        {
          label: mainT('menu.openLink'),
          enabled: /^https?:/i.test(link),
          click: () => openExternal(link)
        },
        {
          label: mainT('menu.copyLink'),
          click: () => clipboard.writeText(link)
        },
        { type: 'separator' }
      )
    }

    if (params.isEditable) {
      items.push(
        { role: 'undo', label: mainT('menu.undo'), enabled: params.editFlags.canUndo },
        { role: 'redo', label: mainT('menu.redo'), enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', label: mainT('menu.cut'), enabled: params.editFlags.canCut },
        { role: 'copy', label: mainT('menu.copy'), enabled: params.editFlags.canCopy },
        { role: 'paste', label: mainT('menu.paste'), enabled: params.editFlags.canPaste },
        { role: 'selectAll', label: mainT('menu.selectAll') }
      )
    } else if (params.selectionText.trim()) {
      items.push(
        { role: 'copy', label: mainT('menu.copy') },
        { role: 'selectAll', label: mainT('menu.selectAll') }
      )
    }

    if (params.mediaType === 'image') {
      items.push({
        label: mainT('menu.copyImage'),
        click: () => {
          try {
            window.webContents.copyImageAt(params.x, params.y)
          } catch {
            // The image may have moved or disappeared before the menu was used.
          }
        }
      })
    }

    while (items.at(-1)?.type === 'separator') items.pop()
    if (items.length === 0) return
    Menu.buildFromTemplate(items).popup({ window })
  })
}
