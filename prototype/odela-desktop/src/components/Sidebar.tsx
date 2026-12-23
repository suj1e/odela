import { useMemo, useState } from 'react'
import type { Bot, Message } from '../types'
import { BlobAvatar } from './BlobAvatar'
import { GearIcon, PlusIcon, SearchIcon, TrashIcon } from './Icons'

interface SidebarProps {
  bots: Bot[]
  messages: Record<string, Message[]>
  selectedBotId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onRequestDelete: (bot: Bot) => void
  onOpenSettings: () => void
}

function summaryOf(list: Message[] | undefined): string {
  if (!list || list.length === 0) return '还没有消息'
  const last = list[list.length - 1]
  return last.text.replace(/\s+/g, ' ').trim()
}

export function Sidebar({
  bots,
  messages,
  selectedBotId,
  onSelect,
  onNew,
  onRequestDelete,
  onOpenSettings,
}: SidebarProps) {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return bots
    return bots.filter((bot) => {
      const summary = summaryOf(messages[bot.id]).toLowerCase()
      return bot.name.toLowerCase().includes(q) || summary.includes(q)
    })
  }, [bots, messages, query])

  return (
    <aside className="sidebar">
      <div className="sidebar-search-row">
        <label className="search-box">
          <SearchIcon size={15} className="search-icon" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索 Bot"
            aria-label="搜索 Bot"
            spellCheck={false}
          />
          {query && (
            <button
              type="button"
              className="search-clear"
              aria-label="清除搜索"
              onClick={() => setQuery('')}
            >
              ×
            </button>
          )}
        </label>
        <button type="button" className="new-bot-btn" onClick={onNew} title="新建 Bot" aria-label="新建 Bot">
          <PlusIcon size={18} />
        </button>
      </div>

      <nav className="bot-list" aria-label="Bot 列表">
        {bots.length === 0 ? (
          <div className="list-empty">
            <p>还没有 Bot</p>
            <button type="button" className="link-btn" onClick={onNew}>
              新建一个 Bot
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="list-empty">
            <p>没有找到匹配的 Bot</p>
            <button type="button" className="link-btn" onClick={() => setQuery('')}>
              清除搜索
            </button>
          </div>
        ) : (
          filtered.map((bot) => {
            const active = bot.id === selectedBotId
            const summary = summaryOf(messages[bot.id])
            return (
              <div key={bot.id} className={`bot-row${active ? ' active' : ''}`}>
                <button
                  type="button"
                  className="bot-main"
                  onClick={() => onSelect(bot.id)}
                  aria-current={active ? 'true' : undefined}
                >
                  <BlobAvatar color={bot.color} seed={bot.id} size={38} />
                  <span className="bot-text">
                    <span className="bot-name">{bot.name}</span>
                    <span className="bot-summary">{summary}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="bot-delete"
                  title={`删除 ${bot.name}`}
                  aria-label={`删除 ${bot.name}`}
                  onClick={() => onRequestDelete(bot)}
                >
                  <TrashIcon size={15} />
                </button>
              </div>
            )
          })
        )}
      </nav>

      <div className="sidebar-footer">
        <button type="button" className="settings-btn" onClick={onOpenSettings}>
          <GearIcon size={15} />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  )
}
