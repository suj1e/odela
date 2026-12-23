import { describe, expect, it } from 'vitest'
import type { Message } from '@shared/protocol'
import { buildTimeline, formatDivider } from './timeline'

function msg(id: string, ts: Date, role: Message['role'] = 'bot'): Message {
  return { id, ts: ts.toISOString(), role, kind: 'text', text: id }
}

describe('timeline / divider formatting (zh-CN)', () => {
  const now = new Date(2026, 11, 23, 12, 0, 0)

  it('formats today / yesterday / same year / other year with HH:mm', () => {
    expect(formatDivider(new Date(2026, 11, 23, 8, 5).toISOString(), now)).toBe('今天 08:05')
    expect(formatDivider(new Date(2026, 11, 22, 23, 59).toISOString(), now)).toBe('昨天 23:59')
    expect(formatDivider(new Date(2026, 10, 2, 9, 7).toISOString(), now)).toBe('11月2日 09:07')
    expect(formatDivider(new Date(2025, 0, 3, 16, 30).toISOString(), now)).toBe('2025年1月3日 16:30')
  })

  it('inserts divider at start, day change or gap > 15min', () => {
    const base = new Date(2026, 11, 23, 10, 0)
    const items = buildTimeline(
      [
        msg('m1', base, 'user'),
        msg('m2', new Date(base.getTime() + 10 * 60_000), 'bot'),
        msg('m3', new Date(base.getTime() + 30 * 60_000), 'bot'),
        msg('m4', new Date(2026, 11, 24, 0, 5), 'user'),
      ],
      now,
    )
    expect(items.filter((item) => item.type === 'divider')).toHaveLength(3)
    expect(items.filter((item) => item.type === 'message')).toHaveLength(4)
  })
})
