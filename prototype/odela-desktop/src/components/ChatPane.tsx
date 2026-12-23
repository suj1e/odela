import { useEffect, useMemo, useRef } from 'react'
import type { Bot, Message } from '../types'
import { BlobAvatar } from './BlobAvatar'
import { Composer } from './Composer'
import { SquiggleIcon } from './Icons'
import { QuestionCard } from './QuestionCard'

interface ChatPaneProps {
  bot: Bot | null
  hasBots: boolean
  messages: Message[]
  typing: boolean
  onSend: (text: string) => void
  onAnswer: (questionId: string, text: string) => void
  onNewBot: () => void
  onAttach: () => void
}

const dividerFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  hour: 'numeric',
  minute: '2-digit',
})

function formatDivider(ts: number): string {
  return dividerFormat.format(new Date(ts))
}

export function ChatPane({
  bot,
  hasBots,
  messages,
  typing,
  onSend,
  onAnswer,
  onNewBot,
  onAttach,
}: ChatPaneProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const items = useMemo(() => {
    const out: Array<
      | { type: 'divider'; key: string; label: string }
      | { type: 'message'; key: string; message: Message }
    > = []
    let prevTs = 0
    for (const m of messages) {
      const needDivider =
        prevTs === 0 ||
        m.ts - prevTs > 15 * 60 * 1000 ||
        new Date(m.ts).toDateString() !== new Date(prevTs).toDateString()
      if (needDivider) {
        out.push({ type: 'divider', key: `div-${m.id}`, label: formatDivider(m.ts) })
      }
      out.push({ type: 'message', key: m.id, message: m })
      prevTs = m.ts
    }
    return out
  }, [messages])

  // Auto-scroll to bottom on new messages, typing state and bot switch.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const id = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight
    })
    return () => cancelAnimationFrame(id)
  }, [bot?.id, messages.length, typing])

  if (!bot) {
    return (
      <main className="chat-pane">
        <div className="chat-empty">
          {hasBots ? (
            <>
              <span className="empty-blob">
                <BlobAvatar color="#3ecf9a" seed="empty" size={72} />
              </span>
              <h2>选择一个 Bot 开始对话</h2>
              <p>从左侧列表里挑一个 Bot，给它交代点事情。</p>
            </>
          ) : (
            <>
              <span className="empty-blob">
                <BlobAvatar color="#9b5cf6" seed="no-bots" size={72} />
              </span>
              <h2>还没有 Bot</h2>
              <p>新建一个 Bot，它会有自己的名字、头像和工作目录。</p>
              <div className="empty-actions">
                <button type="button" className="btn btn-primary" onClick={onNewBot}>
                  新建 Bot
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    )
  }

  return (
    <main className="chat-pane">
      <header className="chat-header">
        <div className="chat-header-left" />
        <div className="chat-title">
          <BlobAvatar color={bot.color} seed={bot.id} size={26} />
          <span>{bot.name}</span>
        </div>
        <div className="chat-header-right" />
      </header>

      <div className="messages-scroll" ref={scrollRef}>
        <div className="messages">
          {messages.length === 0 && !typing && (
            <div className="conversation-empty">
              <p>给 {bot.name} 发第一条消息，开始交代任务。</p>
            </div>
          )}

          {items.map((item) =>
            item.type === 'divider' ? (
              <div key={item.key} className="date-divider">
                <span>{item.label}</span>
              </div>
            ) : (
              <div key={item.key} className={`msg-row ${item.message.role}`}>
                {item.message.kind === 'question' ? (
                  <QuestionCard
                    message={item.message}
                    botName={bot.name}
                    onAnswer={onAnswer}
                  />
                ) : (
                  <div className={`bubble ${item.message.role}`}>{item.message.text}</div>
                )}
              </div>
            ),
          )}

          {typing && (
            <div className="msg-row bot">
              <div className="drafting">
                <SquiggleIcon size={22} className="squiggle" />
                <span>Drafting</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <Composer
        key={bot.id}
        botName={bot.name}
        onSend={onSend}
        onAttach={onAttach}
      />
    </main>
  )
}
