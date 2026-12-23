import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Attachment } from '@shared/protocol'
import { MessageAttachments } from './message-attachments'

const image: Attachment = {
  id: 'a_0123456789ab',
  name: 'shot.png',
  mime: 'image/png',
  size: 1024,
  sha256: 'a'.repeat(64),
  kind: 'image',
}

const file: Attachment = {
  id: 'a_0123456789ac',
  name: 'notes.txt',
  mime: 'text/plain',
  size: 12,
  sha256: 'b'.repeat(64),
  kind: 'file',
}

describe('MessageAttachments', () => {
  it('renders image preview via custom protocol URL and opens preview Dialog', async () => {
    const user = userEvent.setup()
    render(
      <MessageAttachments
        botId="odela"
        attachments={[image]}
        onOpen={vi.fn()}
        onReveal={vi.fn()}
      />,
    )
    const img = screen.getByRole('img', { name: 'shot.png' })
    expect(img).toHaveAttribute('src', 'odela-attachment://odela/a_0123456789ab')
    await user.click(screen.getByRole('button', { name: '预览图片 shot.png' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '用系统应用打开' })).toBeInTheDocument()
  })

  it('renders file card and calls open/reveal, surfacing errors with retry', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn().mockResolvedValue(undefined)
    const onReveal = vi.fn().mockResolvedValue(undefined)
    render(
      <MessageAttachments
        botId="odela"
        attachments={[file]}
        onOpen={onOpen}
        onReveal={onReveal}
      />,
    )
    expect(screen.getByText('notes.txt')).toBeInTheDocument()
    expect(screen.getByText(/12 B/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '打开附件 notes.txt' }))
    await waitFor(() =>
      expect(onOpen).toHaveBeenCalledWith({ botId: 'odela', attachmentId: file.id, name: 'notes.txt' }),
    )
    await user.click(screen.getByRole('button', { name: '在文件夹显示 notes.txt' }))
    expect(onReveal).toHaveBeenCalled()

    const failing = vi.fn().mockRejectedValue(new Error('x'))
    render(
      <MessageAttachments botId="odela" attachments={[file]} onOpen={failing} onReveal={failing} />,
    )
    const openButtons = screen.getAllByRole('button', { name: '打开附件 notes.txt' })
    await user.click(openButtons[1])
    expect(await screen.findByText(/无法打开附件/)).toBeInTheDocument()
  })

  it('shows unavailable state with retry when image fails to load', () => {
    render(
      <MessageAttachments botId="odela" attachments={[image]} onOpen={vi.fn()} onReveal={vi.fn()} />,
    )
    fireEvent.error(screen.getByRole('img', { name: 'shot.png' }))
    expect(screen.getByText('附件不可用')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重试加载 shot.png' })).toBeInTheDocument()
  })
})
