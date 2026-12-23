import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Bot, SearchHit } from '@shared/protocol'
import type { SearchState } from '@/state/app-reducer'
import { BotSidebar } from './bot-sidebar'

const bots: Bot[] = [
  {
    id: 'odela',
    name: 'odela',
    color: '#3ecf9a',
    avatar: 'blob-0',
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
    unread_count: 0,
    last_read_message_id: 'm1',
  },
  {
    id: 'b_nimbus',
    name: 'nimbus',
    color: '#9b5cf6',
    avatar: 'blob-1',
    workspace: '/home/me/odela-workspace/nimbus',
    agent: 'pi',
    terminal_ref: 't8',
    created_at: '2026-12-23T08:00:00.000Z',
    status: 'blocked',
    last_message: null,
    unread_count: 2,
    last_read_message_id: null,
  },
  {
    id: 'b_error',
    name: 'ember',
    color: '#f97316',
    avatar: 'blob-2',
    workspace: '/home/me/odela-workspace/ember',
    agent: 'pi',
    terminal_ref: 't9',
    created_at: '2026-12-23T08:00:00.000Z',
    status: 'error',
    last_message: null,
    unread_count: 0,
    last_read_message_id: null,
  },
]

const emptySearch: SearchState = {
  query: '',
  loading: false,
  error: null,
  result: null,
  jumpLoading: false,
  jumpError: null,
  pendingJump: null,
}

function renderSidebar(overrides: Partial<Parameters<typeof BotSidebar>[0]> = {}) {
  const props = {
    bots,
    loading: false,
    loadError: null,
    selectedBotId: 'odela',
    online: true,
    search: emptySearch,
    onSelect: vi.fn(),
    onNew: vi.fn(),
    onRequestDelete: vi.fn(),
    onOpenSettings: vi.fn(),
    onSearch: vi.fn(),
    onClearSearch: vi.fn(),
    onPickSearchBot: vi.fn(),
    onPickSearchMessage: vi.fn().mockResolvedValue(true),
    onRetryJump: vi.fn().mockResolvedValue(true),
    ...overrides,
  }
  render(
    <TooltipProvider>
      <SidebarProvider>
        <BotSidebar {...props} />
      </SidebarProvider>
    </TooltipProvider>,
  )
  return props
}

describe('BotSidebar', () => {
  it('renders names, summaries, status badges, unread badge and delete action labels', async () => {
    const user = userEvent.setup()
    const { onSelect, onDelete } = { onSelect: vi.fn(), onDelete: vi.fn() }
    const props = {
      ...renderSidebar({ onRequestDelete: onDelete }),
      onSelect,
    }
    expect(props).toBeTruthy()
    expect(screen.getByText('odela')).toBeInTheDocument()
    expect(screen.getByText('帮我更新发布页文案')).toBeInTheDocument()
    expect(screen.getAllByText('还没有消息').length).toBeGreaterThan(0)
    expect(screen.getByText('已阻塞')).toBeInTheDocument()
    expect(screen.getByText('出错')).toBeInTheDocument()
    expect(screen.getByText('未读 2 条')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^nimbus/ }))
    await user.click(screen.getByRole('button', { name: '删除 nimbus' }))
    expect(onDelete).toHaveBeenCalledWith(bots[1])
  })

  it('debounces search calls and renders grouped results with keyboard/click selection', async () => {
    const user = userEvent.setup()
    const hit: SearchHit = {
      botId: 'b_nimbus',
      message: {
        id: 'm_hit',
        ts: '2026-12-23T08:01:00.000Z',
        role: 'user',
        kind: 'text',
        text: '更新发布页文案',
      },
      snippet: '…更新发布页文案…',
    }
    const search: SearchState = {
      ...emptySearch,
      query: '发布',
      result: { bots: [bots[0]], messages: [hit] },
    }
    const props = renderSidebar({ search })
    await user.type(screen.getByRole('textbox', { name: '搜索 Bot' }), '发布')
    await waitFor(() => expect(props.onSearch).toHaveBeenCalledWith('发布'))
    expect(screen.getByText('Bots')).toBeInTheDocument()
    expect(screen.getByText('消息')).toBeInTheDocument()
    expect(screen.getByText(/更新发布页文案/)).toBeInTheDocument()
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    await waitFor(() => expect(props.onPickSearchMessage).toHaveBeenCalledWith(hit))
  })

  it('shows search empty state and clear action', async () => {
    const user = userEvent.setup()
    const props = renderSidebar({
      search: { ...emptySearch, query: '无结果', result: { bots: [], messages: [] } },
    })
    await user.type(screen.getByRole('textbox', { name: '搜索 Bot' }), '无结果')
    expect(screen.getByText('没有找到匹配的 Bot 或消息')).toBeInTheDocument()
    const clearButtons = screen.getAllByRole('button', { name: '清除搜索' })
    await user.click(clearButtons[clearButtons.length - 1])
    expect(screen.getByRole('textbox', { name: '搜索 Bot' })).toHaveValue('')
    expect(props.onClearSearch).toHaveBeenCalled()
  })
})
