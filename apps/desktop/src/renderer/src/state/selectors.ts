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
  return text || '还没有消息'
}

export function filterBots(bots: Bot[], query: string): Bot[] {
  const q = query.trim().toLowerCase()
  if (!q) return bots
  return bots.filter((bot) => {
    const lastText = bot.last_message?.text.replace(/\s+/g, ' ').trim().toLowerCase() ?? ''
    return bot.name.toLowerCase().includes(q) || lastText.includes(q)
  })
}
