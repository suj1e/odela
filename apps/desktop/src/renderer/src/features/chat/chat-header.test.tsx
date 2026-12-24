import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { sampleBot } from '@/test/fake-desktop-bridge'
import { ChatHeader } from './chat-header'

describe('ChatHeader', () => {
  it('renders large circular avatar overlapping the card, name and dynamic status', () => {
    const bot = sampleBot('odela', 'odela', 'working')
    render(<ChatHeader bot={bot} online onEditBot={vi.fn()} />)
    const avatar = document.querySelector('[data-chat-header-avatar]')
    expect(avatar).toHaveClass('size-16', 'rounded-full', '-top-8')
    expect(avatar?.querySelector('[data-blob-avatar]')).toBeInTheDocument()
    expect(screen.getByText('odela')).toHaveClass('truncate', 'font-semibold')
    const status = document.querySelector('[data-chat-header-status="working"]')
    expect(status).toHaveTextContent('任务进行中')
    expect(status).toHaveClass('text-brand')
  })

  it.each([
    ['working', '任务进行中', 'text-brand'],
    ['idle', '空闲', 'text-muted-foreground'],
    ['done', '已完成', 'text-brand'],
    ['blocked', '已阻塞', 'text-destructive'],
    ['error', '出错', 'text-destructive'],
    [null, '暂无状态', 'text-muted-foreground'],
  ] as const)('shows real status %s as %s', (status, label, toneClass) => {
    const bot = sampleBot('odela', 'odela', status)
    render(<ChatHeader bot={bot} online onEditBot={vi.fn()} />)
    const statusEl = document.querySelector(`[data-chat-header-status="${status ?? 'none'}"]`)
    expect(statusEl).toHaveTextContent(label)
    expect(statusEl).toHaveClass(toneClass)
  })

  it('keeps edit button aria-label and fires onEditBot', async () => {
    const user = userEvent.setup()
    const bot = sampleBot('odela', 'odela', 'idle')
    const onEditBot = vi.fn()
    render(<ChatHeader bot={bot} online onEditBot={onEditBot} />)
    const button = screen.getByRole('button', { name: '编辑 odela' })
    expect(button).toBeEnabled()
    await user.click(button)
    expect(onEditBot).toHaveBeenCalledWith(bot)
  })

  it('disables edit button when offline and truncates long names', () => {
    const bot = sampleBot('odela', 'a-very-long-bot-name-'.repeat(8), 'blocked')
    render(<ChatHeader bot={bot} online={false} onEditBot={vi.fn()} />)
    expect(screen.getByRole('button', { name: `编辑 ${bot.name}` })).toBeDisabled()
    expect(screen.getByText(bot.name)).toHaveClass('truncate', 'max-w-full')
  })
})
