import type { Message } from '@shared/protocol'

export type TimelineItem =
  | { type: 'divider'; key: string; label: string }
  | { type: 'message'; key: string; message: Message }

const GAP_MS = 15 * 60 * 1000
const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  hourCycle: 'h23',
})
const monthDayFormatter = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' })
const fullDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
})

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** 中文日期分隔（Intl 24 小时制）：今天/昨天 HH:mm、同年 M月D日 HH:mm、跨年 YYYY年M月D日 HH:mm。 */
export function formatDivider(ts: string, now = new Date()): string {
  const date = new Date(ts)
  if (!Number.isFinite(date.getTime())) return ''
  const time = timeFormatter.format(date)
  if (sameDay(date, now)) return `今天 ${time}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(date, yesterday)) return `昨天 ${time}`
  if (date.getFullYear() === now.getFullYear()) return `${monthDayFormatter.format(date)} ${time}`
  return `${fullDateFormatter.format(date)} ${time}`
}

export function buildTimeline(messages: Message[], now = new Date()): TimelineItem[] {
  const items: TimelineItem[] = []
  let previous: Date | null = null
  for (const message of messages) {
    const date = new Date(message.ts)
    const current = Number.isFinite(date.getTime()) ? date : null
    const needDivider =
      !previous ||
      !current ||
      !sameDay(previous, current) ||
      current.getTime() - previous.getTime() > GAP_MS
    if (needDivider) {
      items.push({ type: 'divider', key: `divider-${message.id}`, label: formatDivider(message.ts, now) })
    }
    items.push({ type: 'message', key: message.id, message })
    if (current) previous = current
  }
  return items
}
