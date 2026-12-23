import type { Bot } from '@shared/protocol'

/** main 侧 Bot 名缓存（仅用于通知标题/托盘摘要；权威数据仍在 daemon）。 */
export class BotDirectory {
  private readonly names = new Map<string, string>()

  setAll(bots: Bot[]): void {
    this.names.clear()
    for (const bot of bots) this.names.set(bot.id, bot.name)
  }

  upsert(bot: Bot): void {
    this.names.set(bot.id, bot.name)
  }

  remove(botId: string): void {
    this.names.delete(botId)
  }

  get(botId: string): string | undefined {
    return this.names.get(botId)
  }
}
