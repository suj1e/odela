import { describe, expect, it, vi } from 'vitest'
import type { UpdaterState } from '@shared/updater'
import { buildTrayMenuTemplate, type TrayMenuAction } from './tray-menu'

function actions(): TrayMenuAction {
  return {
    onToggleWindow: vi.fn(),
    onOpenSettings: vi.fn(),
    onCheckUpdate: vi.fn(),
    onRestartUpdate: vi.fn(),
    onOpenDownloadPage: vi.fn(),
    onQuit: vi.fn(),
  }
}

function labels(updater: UpdaterState, windowVisible = false, unreadTotal = 0): string[] {
  return buildTrayMenuTemplate(
    { windowVisible, unreadTotal, updater, ...{} },
    actions(),
  )
    .filter((item) => item.type !== 'separator')
    .map((item) => item.label ?? '')
}

describe('tray menu template', () => {
  it('shows open/hide, unread count, settings, update check and quit', () => {
    const menu = buildTrayMenuTemplate(
      { windowVisible: true, unreadTotal: 3, updater: { status: 'idle', version: '0.1.75' } },
      actions(),
    )
    expect(menu.find((item) => item.label === '隐藏 odela')).toBeTruthy()
    expect(menu.find((item) => item.label === '未读：3')?.enabled).toBe(false)
    expect(menu.find((item) => item.label === '设置…')).toBeTruthy()
    expect(menu.find((item) => item.label === '检查更新…')).toBeTruthy()
    expect(menu.find((item) => item.label === '退出 odela')).toBeTruthy()
  })

  it('adapts update item for downloaded/checking/downloading/manual/disabled', () => {
    expect(labels({ status: 'downloaded', version: '0.1.75', availableVersion: '0.1.76', percent: 100 })).toContain(
      '重启以更新到 v0.1.76',
    )
    expect(labels({ status: 'checking', version: '0.1.75' })).toContain('正在检查更新…')
    expect(labels({ status: 'downloading', version: '0.1.75', percent: 42.4 })).toContain(
      '正在下载更新…42%',
    )
    expect(labels({ status: 'manual-required', version: '0.1.75', availableVersion: '0.1.76' })).toContain(
      '前往下载页…',
    )
    const disabled = labels({ status: 'disabled', version: '0.1.75' })
    expect(disabled).not.toContain('检查更新…')
  })

  it('wires actions to callbacks', () => {
    const a = actions()
    const menu = buildTrayMenuTemplate(
      { windowVisible: false, unreadTotal: 0, updater: { status: 'idle', version: '0.1.75' } },
      a,
    )
    menu.find((item) => item.label === '打开 odela')?.click?.()
    menu.find((item) => item.label === '退出 odela')?.click?.()
    menu.find((item) => item.label === '检查更新…')?.click?.()
    expect(a.onToggleWindow).toHaveBeenCalled()
    expect(a.onQuit).toHaveBeenCalled()
    expect(a.onCheckUpdate).toHaveBeenCalled()
  })
})
