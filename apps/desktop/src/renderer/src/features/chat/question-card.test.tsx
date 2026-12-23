import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Message } from '@shared/protocol'
import { QuestionCard } from './question-card'

const question: Message = {
  id: 'm_q1',
  ts: '2026-12-23T08:02:00.000Z',
  role: 'bot',
  kind: 'question',
  text: '采用方案 A 吗？',
  options: ['采用', '暂不'],
  answered: false,
}

describe('QuestionCard', () => {
  it('submits an option through the daemon callback and keeps pending disabled', async () => {
    const user = userEvent.setup()
    let resolveAnswer: (value: { status: 'answered'; delivered: boolean }) => void = () => undefined
    const onAnswer = vi.fn(
      () =>
        new Promise<{ status: 'answered'; delivered: boolean }>((resolve) => {
          resolveAnswer = resolve
        }),
    )
    render(<QuestionCard
        botId="odela"
        onPickAttachments={vi.fn().mockResolvedValue([])}
        onDiscardAttachment={vi.fn().mockResolvedValue(undefined)}
        onOpenAttachment={vi.fn().mockResolvedValue(undefined)}
        onRevealAttachment={vi.fn().mockResolvedValue(undefined)}
        message={question}
        botName="odela"
        disabled={false}
        onAnswer={onAnswer}
      />)
    await user.click(screen.getByRole('button', { name: '暂不' }))
    expect(onAnswer).toHaveBeenCalledWith('m_q1', '暂不', [])
    expect(screen.getByRole('button', { name: '暂不' })).toBeDisabled()
    resolveAnswer({ status: 'answered', delivered: true })
  })

  it('renders answered state as read-only', () => {
    render(
      <QuestionCard
        botId="odela"
        onPickAttachments={vi.fn().mockResolvedValue([])}
        onDiscardAttachment={vi.fn().mockResolvedValue(undefined)}
        onOpenAttachment={vi.fn().mockResolvedValue(undefined)}
        onRevealAttachment={vi.fn().mockResolvedValue(undefined)}
        message={{ ...question, answered: true }}
        botName="odela"
        disabled={false}
        onAnswer={vi.fn()}
      />,
    )
    expect(screen.getByText('已回复')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '暂不' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '发送回复' })).not.toBeInTheDocument()
  })

  it('shows an inline retryable error when answer RPC fails', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { code: -32001 }))
    render(<QuestionCard
        botId="odela"
        onPickAttachments={vi.fn().mockResolvedValue([])}
        onDiscardAttachment={vi.fn().mockResolvedValue(undefined)}
        onOpenAttachment={vi.fn().mockResolvedValue(undefined)}
        onRevealAttachment={vi.fn().mockResolvedValue(undefined)}
        message={question}
        botName="odela"
        disabled={false}
        onAnswer={onAnswer}
      />)
    await user.click(screen.getByRole('button', { name: '采用' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('回复失败：操作失败，请重试。请重试。')
  })
})
