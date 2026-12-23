import type { UpdaterState } from '@shared/updater'

export interface TrayMenuAction {
  onToggleWindow: () => void
  onOpenSettings: () => void
  onCheckUpdate: () => void
  onRestartUpdate: () => void
  onOpenDownloadPage: () => void
  onQuit: () => void
}

export interface TrayMenuState {
  windowVisible: boolean
  unreadTotal: number
  updater: UpdaterState
}

export interface TrayMenuItem {
  label?: string
  type?: 'normal' | 'separator'
  enabled?: boolean
  click?: () => void
}

/** 托盘菜单模板（纯函数便于单测；实际 Tray/Menu 在 tray.ts 中构造）。 */
export function buildTrayMenuTemplate(state: TrayMenuState, actions: TrayMenuAction): TrayMenuItem[] {
  const items: TrayMenuItem[] = [
    {
      label: state.windowVisible ? '隐藏 odela' : '打开 odela',
      click: actions.onToggleWindow,
    },
    { label: `未读：${state.unreadTotal}`, enabled: false },
    { type: 'separator' },
    { label: '设置…', click: actions.onOpenSettings },
  ]
  const updater = state.updater
  if (updater.status === 'downloaded' && updater.availableVersion) {
    items.push({
      label: `重启以更新到 v${updater.availableVersion}`,
      click: actions.onRestartUpdate,
    })
  } else if (updater.status === 'checking') {
    items.push({ label: '正在检查更新…', enabled: false })
  } else if (updater.status === 'downloading') {
    items.push({ label: `正在下载更新…${Math.round(updater.percent ?? 0)}%`, enabled: false })
  } else if (updater.status === 'manual-required') {
    items.push({ label: '前往下载页…', click: actions.onOpenDownloadPage })
  } else if (updater.status !== 'disabled') {
    items.push({ label: '检查更新…', click: actions.onCheckUpdate })
  }
  items.push({ type: 'separator' }, { label: '退出 odela', click: actions.onQuit })
  return items
}
