import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BridgeCallError } from '@/bridge/desktop-bridge'
import { sampleBot } from '@/test/fake-desktop-bridge'
import { EditBotDialog } from './edit-bot-dialog'

describe('EditBotDialog', () => {
  it('shows workspace stay-put note, edits fields and submits final values', async () => {
    const user = userEvent.setup()
    const bot = sampleBot('odela', 'odela')
    const onUpdate = vi.fn(async (input) => ({ ...bot, ...input, name: input.name ?? bot.name }))
    const onUpdated = vi.fn()
    render(
      <EditBotDialog
        open
        bot={bot}
        online
        onOpenChange={vi.fn()}
        onUpdate={onUpdate}
        onUpdated={onUpdated}
      />,
    )
    expect(screen.getByText(/工作目录与 hc 终端名保持不变/)).toHaveTextContent(bot.workspace)
    const save = screen.getByRole('button', { name: '保存修改' })
    expect(save).toBeDisabled()
    const nameInput = screen.getByLabelText('名字')
    await user.clear(nameInput)
    await user.type(nameInput, 'odela-two')
    await user.click(screen.getByLabelText('选择头像图案：图案 3'))
    await user.click(screen.getByLabelText('选择颜色：玫红'))
    expect(save).toBeEnabled()
    await user.click(save)
    expect(onUpdate).toHaveBeenCalledWith({
      id: 'odela',
      name: 'odela-two',
      color: '#ec4fa0',
      avatar: 'blob-2',
    })
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
  })

  it('shows field error for duplicate name (-32602) and client validation', async () => {
    const user = userEvent.setup()
    const bot = sampleBot('odela', 'odela')
    const onUpdate = vi.fn().mockRejectedValue(new BridgeCallError({ code: -32602, message: 'bot name already taken: nimbus' }))
    render(
      <EditBotDialog
        open
        bot={bot}
        online
        onOpenChange={vi.fn()}
        onUpdate={onUpdate}
        onUpdated={vi.fn()}
      />,
    )
    const nameInput = screen.getByLabelText('名字')
    await user.clear(nameInput)
    await user.type(nameInput, 'nimbus')
    await user.click(screen.getByRole('button', { name: '保存修改' }))
    expect(await screen.findByText('名字已被其他 Bot 使用，请换一个名字。')).toBeInTheDocument()

    await user.clear(nameInput)
    await user.type(nameInput, 'Bad Name')
    await user.click(screen.getByRole('button', { name: '保存修改' }))
    expect(await screen.findByText(/名字只能用小写字母/)).toBeInTheDocument()
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })
  it('distinguishes -32602 avatar vs generic invalid params by kind/message instead of assuming name conflict', async () => {
    const user = userEvent.setup()
    const bot = sampleBot('odela', 'odela')
    const onUpdate = vi
      .fn()
      .mockRejectedValueOnce(new BridgeCallError({ code: -32602, message: 'invalid avatar: expected blob-0..blob-4' }))
      .mockRejectedValueOnce(new BridgeCallError({ code: -32602, message: 'unexpected invalid params' }))
    render(
      <EditBotDialog open bot={bot} online onOpenChange={vi.fn()} onUpdate={onUpdate} onUpdated={vi.fn()} />,
    )
    await user.click(screen.getByLabelText('选择头像图案：图案 2'))
    await user.click(screen.getByRole('button', { name: '保存修改' }))
    expect(await screen.findByText('头像图案无效，请重新选择。')).toBeInTheDocument()
    expect(screen.queryByText('名字已被其他 Bot 使用，请换一个名字。')).not.toBeInTheDocument()
    await user.click(screen.getByLabelText('选择头像图案：图案 3'))
    await user.click(screen.getByRole('button', { name: '保存修改' }))
    expect(await screen.findByText('保存失败：内容无效，请检查后重试。')).toBeInTheDocument()
    expect(screen.queryByText('名字已被其他 Bot 使用，请换一个名字。')).not.toBeInTheDocument()
  })
})
