import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UpdaterState } from '@shared/updater'
import { SettingsUpdateSection } from './settings-update-section'

function props(updater: UpdaterState, overrides: Record<string, unknown> = {}) {
  return {
    updater,
    autoCheckUpdates: true,
    preferencesReady: true,
    onUpdatePreferences: vi.fn().mockResolvedValue(undefined),
    onCheck: vi.fn().mockResolvedValue(updater),
    onDownload: vi.fn().mockResolvedValue(updater),
    onInstall: vi.fn().mockResolvedValue(undefined),
    onOpenDownloadPage: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

describe('SettingsUpdateSection state machine UI', () => {
  it('shows idle/version and triggers check + autoCheck preference', async () => {
    const user = userEvent.setup()
    const p = props({ status: 'idle', version: '0.1.75' })
    render(<SettingsUpdateSection {...p} />)
    expect(screen.getByText('v0.1.75')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '检查更新' }))
    await waitFor(() => expect(p.onCheck).toHaveBeenCalled())
    await user.click(screen.getByRole('switch', { name: '自动检查更新' }))
    expect(p.onUpdatePreferences).toHaveBeenCalledWith({ autoCheckUpdates: false })
  })

  it('shows progress while downloading and does not fake installation', () => {
    render(
      <SettingsUpdateSection
        {...props({ status: 'downloading', version: '0.1.75', availableVersion: '0.1.76', percent: 42 })}
      />,
    )
    expect(screen.getByText(/正在下载更新… 42%/)).toBeInTheDocument()
    expect(screen.getByLabelText('更新下载进度')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '重启安装' })).not.toBeInTheDocument()
  })

  it('requires confirm dialog before restart install', async () => {
    const user = userEvent.setup()
    const p = props({ status: 'downloaded', version: '0.1.75', availableVersion: '0.1.76', percent: 100 })
    render(<SettingsUpdateSection {...p} />)
    await user.click(screen.getByRole('button', { name: '重启安装' }))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(p.onInstall).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '立即重启' }))
    await waitFor(() => expect(p.onInstall).toHaveBeenCalled())
  })

  it('offers manual download page and retries errors with readable copy', async () => {
    const user = userEvent.setup()
    const manual = props({ status: 'manual-required', version: '0.1.75', availableVersion: '0.1.76', manualRequired: true })
    const { unmount } = render(<SettingsUpdateSection {...manual} />)
    expect(screen.getByText(/当前平台无法自动安装更新/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '前往下载页' }))
    expect(manual.onOpenDownloadPage).toHaveBeenCalled()
    unmount()

    const errorProps = props({ status: 'error', version: '0.1.75', error: '网络不可用，无法检查更新，请检查网络后重试' })
    render(<SettingsUpdateSection {...errorProps} />)
    expect(screen.getByText('网络不可用，无法检查更新，请检查网络后重试')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(errorProps.onCheck).toHaveBeenCalled())
  })

  it('shows disabled explanation in dev/unpackaged mode', () => {
    render(<SettingsUpdateSection {...props({ status: 'disabled', version: '0.1.75' })} />)
    expect(screen.getByText('开发模式或未打包构建不检查更新。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '检查更新' })).not.toBeInTheDocument()
  })
})
