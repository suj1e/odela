import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BridgeCallError } from '@/bridge/desktop-bridge'
import { NewBotDialog } from './new-bot-dialog'

const config = {
  default_agent: 'pi',
  workspace_root: '/home/me/odela-workspace',
  data_dir: '/home/me/.odela',
}

describe('NewBotDialog', () => {
  it('uses bots.suggest data, re-rolls via suggest, and creates with final name/color', async () => {
    const user = userEvent.setup()
    const onSuggest = vi
      .fn()
      .mockResolvedValueOnce({ name: 'nimbus', color: '#9b5cf6', avatar: 'blob-1', workspace: '/home/me/odela-workspace/nimbus' })
      .mockResolvedValueOnce({ name: 'willow', color: '#f97316', avatar: 'blob-2', workspace: '/home/me/odela-workspace/willow' })
    const onCreate = vi.fn(async (input: { name?: string; color?: string; avatar?: string }) => ({
      id: 'b_willow',
      name: input.name ?? 'willow',
      color: input.color ?? '#f97316',
      avatar: 'blob-2' as const,
      workspace: '/home/me/odela-workspace/willow',
      agent: 'pi',
      terminal_ref: 't8',
      created_at: '2026-12-23T08:05:00.000Z',
      status: 'idle' as const,
      last_message: null,
      unread_count: 0,
      last_read_message_id: null,
    }))
    const onCreated = vi.fn()
    render(
      <NewBotDialog
        open
        online
        config={config}
        onOpenChange={vi.fn()}
        onEnsureConfig={vi.fn()}
        onSuggest={onSuggest}
        onCreate={onCreate}
        onCreated={onCreated}
      />,
    )
    const input = await screen.findByDisplayValue('nimbus')
    expect(screen.getByText('/home/me/odela-workspace/nimbus')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /换一个/ }))
    await waitFor(() => expect(input).toHaveValue('willow'))
    expect(onSuggest).toHaveBeenCalledTimes(2)

    await user.click(screen.getByLabelText('选择颜色：琥珀'))
    await user.clear(input)
    await user.type(input, 'my-bot')
    expect(screen.getByText('/home/me/odela-workspace/my-bot')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: '创建 Bot' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: '创建 Bot' }))
    expect(onCreate).toHaveBeenCalledWith({ name: 'my-bot', color: '#f2c14e', avatar: 'blob-2' })
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
  })

  it('shows the daemon validation error on the name field (-32003)', async () => {
    const user = userEvent.setup()
    const onCreate = vi.fn().mockRejectedValue(new BridgeCallError({ code: -32003, message: 'invalid_bot_name' }))
    render(
      <NewBotDialog
        open
        online
        config={config}
        onOpenChange={vi.fn()}
        onEnsureConfig={vi.fn()}
        onSuggest={vi.fn().mockResolvedValue({ name: 'nimbus', color: '#9b5cf6', avatar: 'blob-1', workspace: '/w/nimbus' })}
        onCreate={onCreate}
        onCreated={vi.fn()}
      />,
    )
    await screen.findByDisplayValue('nimbus')
    await waitFor(() => expect(screen.getByRole('button', { name: '创建 Bot' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: '创建 Bot' }))
    expect(await screen.findByText(/名字不合法/)).toBeInTheDocument()
  })
  it('validates invalid name locally with the contract rule without calling create', async () => {
    const user = userEvent.setup()
    const onCreate = vi.fn()
    render(
      <NewBotDialog
        open
        online
        config={config}
        onOpenChange={vi.fn()}
        onEnsureConfig={vi.fn()}
        onSuggest={vi.fn().mockResolvedValue({ name: 'nimbus', color: '#9b5cf6', avatar: 'blob-1', workspace: '/w/nimbus' })}
        onCreate={onCreate}
        onCreated={vi.fn()}
      />,
    )
    const input = await screen.findByDisplayValue('nimbus')
    await user.clear(input)
    await user.type(input, 'Bad Name!')
    await waitFor(() => expect(screen.getByRole('button', { name: '创建 Bot' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: '创建 Bot' }))
    expect(await screen.findByText('名字只能用小写字母、数字、- 和 _，以字母或数字开头。')).toBeInTheDocument()
    expect(onCreate).not.toHaveBeenCalled()
  })
})
