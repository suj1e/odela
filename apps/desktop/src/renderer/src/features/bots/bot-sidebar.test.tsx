import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Bot } from '@shared/protocol'
import { BotSidebar } from './bot-sidebar'

const bots: Bot[] = [
  {
    id: 'odela',
    name: 'odela',
    color: '#3ecf9a',
    workspace: '/home/me/odela-workspace/odela',
    agent: 'pi',
    terminal_ref: 't7',
    created_at: '2026-12-23T08:00:00.000Z',
    status: 'working',
    last_message: {
      id: 'm1',
      ts: '2026-12-23T08:01:00.000Z',
      role: 'user',
      kind: 'text',
      text: '帮我更新发布页文案',
    },
  },
  {
    id: 'b_nimbus',
    name: 'nimbus',
    color: '#9b5cf6',
    workspace: '/home/me/odela-workspace/nimbus',
    agent: 'pi',
    terminal_ref: 't8',
    created_at: '2026-12-23T08:00:00.000Z',
    status: 'blocked',
    last_message: null,
  },
  {
    id: 'b_error',
    name: 'ember',
    color: '#f97316',
    workspace: '/home/me/odela-workspace/ember',
    agent: 'pi',
    terminal_ref: 't9',
    created_at: '2026-12-23T08:00:00.000Z',
    status: 'error',
    last_message: null,
  },
]

function renderSidebar() {
  const onSelect = vi.fn()
  const onNew = vi.fn()
  const onDelete = vi.fn()
  render(
    <TooltipProvider>
      <SidebarProvider>
        <BotSidebar
        bots={bots}
        loading={false}
        loadError={null}
        selectedBotId="odela"
        online
        onSelect={onSelect}
        onNew={onNew}
        onRequestDelete={onDelete}
          onOpenSettings={vi.fn()}
        />
      </SidebarProvider>
    </TooltipProvider>,
  )
  return { onSelect, onNew, onDelete }
}

describe('BotSidebar', () => {
  it('renders names, real summaries, active state and delete action labels', async () => {
    const user = userEvent.setup()
    const { onSelect, onDelete } = renderSidebar()
    expect(screen.getByText('odela')).toBeInTheDocument()
    expect(screen.getByText('帮我更新发布页文案')).toBeInTheDocument()
    expect(screen.getByText('nimbus')).toBeInTheDocument()
    expect(screen.getAllByText('还没有消息').length).toBeGreaterThan(0)
    expect(screen.getByText('已阻塞')).toBeInTheDocument()
    expect(screen.getByText('出错')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^nimbus/ }))
    expect(onSelect).toHaveBeenCalledWith('b_nimbus')
    await user.click(screen.getByRole('button', { name: '删除 nimbus' }))
    expect(onDelete).toHaveBeenCalledWith(bots[1])
  })

  it('filters by name or summary and shows the search empty state', async () => {
    const user = userEvent.setup()
    renderSidebar()
    await user.type(screen.getByRole('textbox', { name: '搜索 Bot' }), '没有这个')
    expect(screen.getByText('没有找到匹配的 Bot')).toBeInTheDocument()
    const clearButtons = screen.getAllByRole('button', { name: '清除搜索' })
    await user.click(clearButtons[clearButtons.length - 1])
    expect(screen.getByText('nimbus')).toBeInTheDocument()
    const searchBox = screen.getByRole('textbox', { name: '搜索 Bot' })
    await user.type(searchBox, '发布页')
    expect(screen.getByText('odela')).toBeInTheDocument()
    expect(screen.queryByText('nimbus')).not.toBeInTheDocument()
  })
})
