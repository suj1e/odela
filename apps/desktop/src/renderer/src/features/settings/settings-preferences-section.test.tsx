import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DEFAULT_PREFERENCES } from '@shared/preferences'
import { SettingsPreferencesSection } from './settings-preferences-section'

describe('SettingsPreferencesSection', () => {
  it('updates closeToTray inverse, notifications and shortcut switches', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn(async (patch) => ({ ...DEFAULT_PREFERENCES, ...patch }))
    render(
      <SettingsPreferencesSection
        preferences={DEFAULT_PREFERENCES}
        loading={false}
        error={null}
        capabilities={{ trayAvailable: true, notificationsSupported: true, shortcutState: 'registered', herdrStatus: { state: 'idle', message: '尚未同步到 herdr-app', managedCount: 0 } }}
        platform="win32"
        onUpdate={onUpdate}
        onRetry={vi.fn()}
        onOpenNotificationSettings={vi.fn().mockResolvedValue(undefined)}
      />,
    )
    expect(screen.getByText(/最小化到托盘继续运行/)).toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: '关闭窗口时退出 odela' }))
    expect(onUpdate).toHaveBeenCalledWith({ closeToTray: false })
    await user.click(screen.getByRole('switch', { name: '桌面通知' }))
    expect(onUpdate).toHaveBeenCalledWith({ notificationsEnabled: false })
    await user.click(screen.getByRole('switch', { name: '全局快捷键' }))
    expect(onUpdate).toHaveBeenCalledWith({ globalShortcutEnabled: false })
    expect(screen.getByText('按 Ctrl+Shift+O 显示或隐藏 odela 窗口。')).toBeInTheDocument()
  })

  it('degrades on no tray / unsupported notifications and reports shortcut failure', async () => {
    const user = userEvent.setup()
    render(
      <SettingsPreferencesSection
        preferences={DEFAULT_PREFERENCES}
        loading={false}
        error={null}
        capabilities={{
          trayAvailable: false,
          notificationsSupported: false,
          shortcutState: 'failed',
          shortcutError: '全局快捷键注册失败，可能被其他应用占用',
          herdrStatus: { state: 'idle', message: '尚未同步到 herdr-app', managedCount: 0 },
        }}
        platform="linux"
        onUpdate={vi.fn().mockResolvedValue(DEFAULT_PREFERENCES)}
        onRetry={vi.fn()}
        onOpenNotificationSettings={vi.fn().mockResolvedValue(undefined)}
      />,
    )
    expect(screen.getByText(/当前环境未启用系统托盘/)).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: '关闭窗口时退出 odela' })).toBeDisabled()
    expect(screen.getByText('当前系统不支持桌面通知。')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: '桌面通知' })).toBeDisabled()
    expect(screen.getByText('全局快捷键注册失败，可能被其他应用占用')).toBeInTheDocument()
    expect(screen.getByText('按 Ctrl+Shift+O 显示或隐藏 odela 窗口。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '打开系统通知设置' })).not.toBeInTheDocument()
  })

  it('shows retry alert when preferences fail to load', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    render(
      <SettingsPreferencesSection
        preferences={null}
        loading={false}
        error="无法连接 odela"
        capabilities={null}
        platform="win32"
        onUpdate={vi.fn()}
        onRetry={onRetry}
        onOpenNotificationSettings={vi.fn()}
      />,
    )
    expect(screen.getByText('无法读取桌面偏好')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(onRetry).toHaveBeenCalled()
  })
  it('shows macOS shortcut symbols when platform is darwin', () => {
    render(
      <SettingsPreferencesSection
        preferences={DEFAULT_PREFERENCES}
        loading={false}
        error={null}
        capabilities={{ trayAvailable: true, notificationsSupported: true, shortcutState: 'registered', herdrStatus: { state: 'idle', message: '尚未同步到 herdr-app', managedCount: 0 } }}
        platform="darwin"
        onUpdate={vi.fn().mockResolvedValue(DEFAULT_PREFERENCES)}
        onRetry={vi.fn()}
        onOpenNotificationSettings={vi.fn().mockResolvedValue(undefined)}
      />,
    )
    expect(screen.getByText('按 ⌘⇧O 显示或隐藏 odela 窗口。')).toBeInTheDocument()
    expect(screen.getByText(/隐藏窗口.*程序坞.*菜单栏图标/)).toBeInTheDocument()
    expect(screen.queryByText(/最小化到托盘继续运行/)).not.toBeInTheDocument()
  })
  it('defaults herdr-app integration on, toggles preference and renders real status', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn(async (patch) => ({ ...DEFAULT_PREFERENCES, ...patch }))
    const { rerender } = render(
      <SettingsPreferencesSection
        preferences={DEFAULT_PREFERENCES}
        loading={false}
        error={null}
        capabilities={{
          trayAvailable: true,
          notificationsSupported: true,
          shortcutState: 'registered',
          herdrStatus: { state: 'idle', message: '尚未同步到 herdr-app', managedCount: 0 },
        }}
        herdrStatus={{ state: 'idle', message: '尚未同步到 herdr-app', managedCount: 0 }}
        platform="win32"
        onUpdate={onUpdate}
        onRetry={vi.fn()}
        onOpenNotificationSettings={vi.fn().mockResolvedValue(undefined)}
      />,
    )
    const sw = screen.getByRole('switch', { name: '在 herdr-app 中显示 Bot 终端' })
    expect(sw).toBeChecked()
    expect(screen.getByText('尚未同步到 herdr-app')).toBeInTheDocument()
    await user.click(sw)
    expect(onUpdate).toHaveBeenCalledWith({ showBotInHerdrApp: false })

    rerender(
      <SettingsPreferencesSection
        preferences={{ ...DEFAULT_PREFERENCES, showBotInHerdrApp: false }}
        loading={false}
        error={null}
        capabilities={{
          trayAvailable: true,
          notificationsSupported: true,
          shortcutState: 'registered',
          herdrStatus: {
            state: 'unavailable',
            message: 'herdr-app 未运行或不可用',
            managedCount: 0,
          },
        }}
        herdrStatus={{
          state: 'unavailable',
          message: 'herdr-app 未运行或不可用',
          managedCount: 0,
        }}
        platform="win32"
        onUpdate={onUpdate}
        onRetry={vi.fn()}
        onOpenNotificationSettings={vi.fn().mockResolvedValue(undefined)}
      />,
    )
    expect(screen.getByText('herdr-app 未运行或不可用')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: '在 herdr-app 中显示 Bot 终端' })).not.toBeChecked()

    rerender(
      <SettingsPreferencesSection
        preferences={DEFAULT_PREFERENCES}
        loading={false}
        error={null}
        capabilities={{
          trayAvailable: true,
          notificationsSupported: true,
          shortcutState: 'registered',
          herdrStatus: { state: 'error', message: '同步 herdr-app 失败（1 个终端），稍后重试', managedCount: 0 },
        }}
        herdrStatus={{ state: 'error', message: '同步 herdr-app 失败（1 个终端），稍后重试', managedCount: 0 }}
        platform="win32"
        onUpdate={onUpdate}
        onRetry={vi.fn()}
        onOpenNotificationSettings={vi.fn().mockResolvedValue(undefined)}
      />,
    )
    expect(screen.getByText('同步 herdr-app 失败（1 个终端），稍后重试')).toBeInTheDocument()
  })
})
