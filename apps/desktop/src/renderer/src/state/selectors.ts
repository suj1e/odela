import type { Bot, Message } from '@shared/protocol'
import type { AppState } from './app-reducer'

export function selectedBot(state: AppState): Bot | null {
  return state.bots.find((bot) => bot.id === state.selectedBotId) ?? null
}

export function selectedMessages(state: AppState): Message[] {
  return state.selectedBotId ? (state.messages[state.selectedBotId] ?? []) : []
}

export function summaryOf(bot: Bot): string {
  const text = bot.last_message?.text.replace(/\s+/g, ' ').trim()
  if (text) return text
  const attachment = bot.last_message?.attachments?.[0]
  return attachment ? `发送了附件：${attachment.name}` : '还没有消息'
}

export function filterBots(bots: Bot[], query: string): Bot[] {
  const q = query.trim().toLowerCase()
  if (!q) return bots
  return bots.filter((bot) => {
    const lastText = bot.last_message?.text.replace(/\s+/g, ' ').trim().toLowerCase() ?? ''
    return bot.name.toLowerCase().includes(q) || lastText.includes(q)
  })
}

export function totalUnread(bots: Bot[]): number {
  return bots.reduce((sum, bot) => sum + Math.max(0, bot.unread_count), 0)
}

export function formatUnreadCount(count: number): string {
  return count > 99 ? '99+' : String(count)
}

/** 在消息片段中高亮匹配（大小写不敏感字面匹配，返回分段）。 */
export function highlightParts(
  text: string,
  query: string,
): Array<{ text: string; match: boolean }> {
  const q = query.trim()
  if (!q) return [{ text, match: false }]
  const lowerText = text.toLowerCase()
  const lowerQuery = q.toLowerCase()
  const parts: Array<{ text: string; match: boolean }> = []
  let index = 0
  while (index < text.length) {
    const found = lowerText.indexOf(lowerQuery, index)
    if (found === -1) {
      parts.push({ text: text.slice(index), match: false })
      break
    }
    if (found > index) parts.push({ text: text.slice(index, found), match: false })
    parts.push({ text: text.slice(found, found + q.length), match: true })
    index = found + q.length
  }
  return parts.length > 0 ? parts : [{ text, match: false }]
}
