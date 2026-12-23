import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Attachment } from '@shared/protocol'
import { Composer } from './composer'

const attachment: Attachment = {
  id: 'a_0123456789ab',
  name: 'shot.png',
  mime: 'image/png',
  size: 1024,
  sha256: 'a'.repeat(64),
  kind: 'image',
}

function ComposerHarness({
  onSend,
  onPick,
  onDiscard,
}: {
  onSend: (text: string, ids: string[]) => Promise<void>
  onPick: (botId: string, maxCount: number) => Promise<Attachment[]>
  onDiscard: (botId: string, attachmentId: string) => Promise<void>
}) {
  const [value, setValue] = useState('')
  return (
    <Composer
      botId="odela"
      botName="odela"
      disabled={false}
      value={value}
      onChange={setValue}
      onPickAttachments={onPick}
      onDiscardAttachment={onDiscard}
      onSend={onSend}
    />
  )
}

describe('Composer attachments', () => {
  it('picks attachments, sends text + ids, clears on success', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn().mockResolvedValue(undefined)
    render(
      <ComposerHarness
        onSend={onSend}
        onPick={vi.fn().mockResolvedValue([attachment])}
        onDiscard={vi.fn().mockResolvedValue(undefined)}
      />,
    )
    await user.click(screen.getByRole('button', { name: '添加附件' }))
    expect(await screen.findByText('shot.png')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: '给 odela 发消息' }), 'check')
    await user.click(screen.getByRole('button', { name: '发送消息' }))
    await waitFor(() => expect(onSend).toHaveBeenCalledWith('check', [attachment.id]))
    expect(screen.getByRole('textbox', { name: '给 odela 发消息' })).toHaveValue('')
    expect(screen.queryByText('shot.png')).not.toBeInTheDocument()
  })

  it('shows pick failure with retry and allows removing a chip', async () => {
    const user = userEvent.setup()
    const onPick = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('x'), { code: -32012 }))
      .mockResolvedValueOnce([attachment])
    const onDiscard = vi.fn().mockResolvedValue(undefined)
    render(
      <ComposerHarness
        onSend={vi.fn().mockResolvedValue(undefined)}
        onPick={onPick}
        onDiscard={onDiscard}
      />,
    )
    await user.click(screen.getByRole('button', { name: '添加附件' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('无法添加附件')
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('shot.png')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '移除附件 shot.png' }))
    expect(onDiscard).toHaveBeenCalledWith('odela', attachment.id)
    expect(screen.queryByText('shot.png')).not.toBeInTheDocument()
  })
})
