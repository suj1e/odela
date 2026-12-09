import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  shell,
  type MenuItemConstructorOptions
} from 'electron'
import { IPC } from '../shared/ipc'
import { PANE_IPC, type PaneTarget } from '../shared/pane'
import { mainT } from './i18n'

function targetWindow(): BrowserWindow | null {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
}

function send(channel: string): void {
  const window = targetWindow()
  if (!window) return
  window.show()
  window.focus()
  window.webContents.send(channel)
}

function sendPane(pane: PaneTarget): void {
  const window = targetWindow()
  if (!window) return
  window.show()
  window.focus()
  window.webContents.send(PANE_IPC.open, { pane })
}

function sendTab(tab: string): void {
  const window = targetWindow()
  if (!window) return
  window.show()
  window.focus()
  window.webContents.send(IPC.appOpenTab, tab)
}

function closeRightPanel(): void {
  const window = targetWindow()
  if (!window) return
  window.webContents.send(PANE_IPC.close, { pane: 'browser' })
}

function openExternal(url: string): void {
  try {
    const target = new URL(url)
    if (target.protocol === 'http:' || target.protocol === 'https:') {
      void shell.openExternal(target.toString())
    }
  } catch {
    // Menu links are constants; ignore malformed values rather than opening them.
  }
}

function restartApp(): void {
  app.relaunch()
  app.exit(0)
}

function showAbout(): void {
  const window = targetWindow()
  const options = {
    type: 'info' as const,
    title: 'odela',
    message: `odela ${app.getVersion()}`,
    detail: 'A cross-platform agent workbench.',
    buttons: ['OK']
  }
  void (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
}

function editMenu(): MenuItemConstructorOptions {
  return {
    label: mainT('menu.edit'),
    submenu: [
      { role: 'undo', label: mainT('menu.undo') },
      { role: 'redo', label: mainT('menu.redo') },
      { type: 'separator' },
      { role: 'cut', label: mainT('menu.cut') },
      { role: 'copy', label: mainT('menu.copy') },
      { role: 'paste', label: mainT('menu.paste') },
      { role: 'selectAll', label: mainT('menu.selectAll') }
    ]
  }
}

function viewMenu(): MenuItemConstructorOptions {
  return {
    label: mainT('menu.view'),
    submenu: [
      {
        label: mainT('menu.toggleSidebar'),
        accelerator: 'CmdOrCtrl+B',
        click: () => send(IPC.appToggleSidebar)
      },
      {
        label: mainT('menu.toggleRightPanel'),
        click: () => send(IPC.appToggleRightPanel)
      },
      { type: 'separator' },
      {
        label: mainT('menu.browser'),
        accelerator: 'CmdOrCtrl+Shift+B',
        click: () => sendPane('browser')
      },
      {
        label: mainT('menu.files'),
        accelerator: 'CmdOrCtrl+Shift+F',
        click: () => sendPane('files')
      },
      {
        label: mainT('menu.terminal'),
        accelerator: 'CmdOrCtrl+J',
        click: () => sendPane('terminal')
      },
      {
        label: mainT('menu.subagents'),
        accelerator: 'CmdOrCtrl+Shift+A',
        click: () => sendTab('subagents')
      },
      {
        label: mainT('menu.closeRightPanel'),
        click: closeRightPanel
      },
      ...(!app.isPackaged
        ? [
            { type: 'separator' as const },
            { role: 'reload' as const, label: mainT('menu.reload') },
            { role: 'forceReload' as const, label: mainT('menu.forceReload') },
            { role: 'toggleDevTools' as const, label: mainT('menu.toggleDevTools') },
            { type: 'separator' as const }
          ]
        : [{ type: 'separator' as const }]),
      { role: 'resetZoom', label: mainT('menu.resetZoom') },
      { role: 'zoomIn', label: mainT('menu.zoomIn') },
      { role: 'zoomOut', label: mainT('menu.zoomOut') },
      { type: 'separator' },
      { role: 'togglefullscreen', label: mainT('menu.toggleFullscreen') }
    ]
  }
}

function windowMenu(): MenuItemConstructorOptions {
  return {
    label: mainT('menu.window'),
    submenu: [
      { role: 'minimize', label: mainT('menu.minimize') },
      { role: 'zoom', label: mainT('menu.zoom') },
      ...(process.platform === 'darwin'
        ? [{ type: 'separator' as const }, { role: 'front' as const, label: mainT('menu.front') }]
        : [])
    ]
  }
}

function helpMenu(): MenuItemConstructorOptions {
  return {
    role: 'help',
    label: mainT('menu.help'),
    submenu: [
      { label: mainT('menu.website'), click: () => openExternal('https://odela.beer') },
      {
        label: mainT('menu.releases'),
        click: () => openExternal('https://odela.beer/download')
      },
      ...(process.platform === 'darwin'
        ? []
        : [{ type: 'separator' as const }, { label: mainT('menu.about'), click: showAbout }])
    ]
  }
}

function template(): MenuItemConstructorOptions[] {
  const file: MenuItemConstructorOptions = {
    id: 'file',
    label: mainT('menu.file'),
    submenu: [
      ...(process.platform === 'darwin'
        ? []
        : [
            {
              label: mainT('menu.settings'),
              accelerator: 'CmdOrCtrl+,',
              click: () => send(IPC.appOpenSettings)
            },
            { type: 'separator' as const }
          ]),
      {
        label: mainT('menu.newSession'),
        accelerator: 'CmdOrCtrl+N',
        click: () => send(IPC.appNewSession)
      },
      { type: 'separator' },
      {
        label: mainT('menu.restart'),
        click: restartApp
      },
      { type: 'separator' },
      { role: 'close', label: mainT('menu.closeWindow') },
      ...(process.platform === 'darwin'
        ? []
        : [{ role: 'quit' as const, label: mainT('menu.quit') }])
    ]
  }

  const appMenu: MenuItemConstructorOptions = {
    id: 'app',
    label: app.name,
    submenu: [
      { label: mainT('menu.about'), click: showAbout },
      { type: 'separator' },
      {
        label: mainT('menu.settings'),
        accelerator: 'CmdOrCtrl+,',
        click: () => send(IPC.appOpenSettings)
      },
      { type: 'separator' },
      { role: 'services' },
      { type: 'separator' },
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      { type: 'separator' },
      { label: mainT('menu.restart'), click: restartApp },
      { role: 'quit', label: mainT('menu.quit') }
    ]
  }

  return [
    ...(process.platform === 'darwin' ? [appMenu] : []),
    file,
    { ...editMenu(), id: 'edit' },
    { ...viewMenu(), id: 'view' },
    { ...windowMenu(), id: 'window' },
    { ...helpMenu(), id: 'help' }
  ]
}

export function installApplicationMenu(): void {
  app.setAboutPanelOptions({
    applicationName: 'odela',
    applicationVersion: app.getVersion(),
    copyright: 'Copyright © 2026 odela'
  })
  Menu.setApplicationMenu(Menu.buildFromTemplate(template()))
}

export function refreshApplicationMenu(): void {
  installApplicationMenu()
}
