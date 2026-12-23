import { useCallback, useEffect, useRef, useState } from 'react'
import { ChatPane } from './components/ChatPane'
import { ConfirmModal } from './components/ConfirmModal'
import { NewBotModal } from './components/NewBotModal'
import { SettingsModal } from './components/SettingsModal'
import { Sidebar } from './components/Sidebar'
import {
  ackFor,
  answerReplyFor,
  createSeedState,
  greetingFor,
  makeMessage,
  questionFor,
  replyFor,
  uid,
} from './data'
import { clearState, loadState, saveState } from './storage'
import type { AppState, Bot, Message } from './types'

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState())
  const [typing, setTyping] = useState<Record<string, boolean>>({})
  const [newBotOpen, setNewBotOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [botToDelete, setBotToDelete] = useState<Bot | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const stateRef = useRef(state)
  const timersRef = useRef<Set<number>>(new Set())
  const toastTimerRef = useRef<number | null>(null)

  useEffect(() => {
    stateRef.current = state
    saveState(state)
  }, [state])

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id))
      timersRef.current.clear()
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const showToast = useCallback((text: string) => {
    setToast(text)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400)
  }, [])

  const schedule = useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id)
      fn()
    }, ms)
    timersRef.current.add(id)
  }, [])

  const setTypingFor = useCallback((botId: string, value: boolean) => {
    setTyping((prev) => {
      if (value) {
        if (prev[botId]) return prev
        return { ...prev, [botId]: true }
      }
      if (!prev[botId]) return prev
      const next = { ...prev }
      delete next[botId]
      return next
    })
  }, [])

  const appendBotMessage = useCallback((botId: string, extra: Partial<Message> & { text: string }) => {
    setState((prev) => {
      if (!prev.bots.some((b) => b.id === botId)) return prev
      const msg = makeMessage(botId, 'bot', extra.text, extra)
      return {
        ...prev,
        messages: { ...prev.messages, [botId]: [...(prev.messages[botId] ?? []), msg] },
      }
    })
  }, [])

  const selectBot = useCallback((id: string) => {
    setState((prev) => (prev.selectedBotId === id ? prev : { ...prev, selectedBotId: id }))
  }, [])

  const sendMessage = useCallback(
    (botId: string, raw: string) => {
      const text = raw.trim()
      if (!text) return
      if (!stateRef.current.bots.some((b) => b.id === botId)) return

      const turn = (stateRef.current.flow[botId]?.turn ?? 0) + 1
      const pendingQuestion = (stateRef.current.messages[botId] ?? []).some(
        (m) => m.kind === 'question' && !m.answered,
      )
      const askQuestion = turn % 2 === 1 && !pendingQuestion

      setState((prev) => {
        if (!prev.bots.some((b) => b.id === botId)) return prev
        return {
          ...prev,
          messages: {
            ...prev.messages,
            [botId]: [...(prev.messages[botId] ?? []), makeMessage(botId, 'user', text)],
          },
          flow: { ...prev.flow, [botId]: { turn } },
        }
      })

      setTypingFor(botId, true)
      schedule(850, () => {
        if (!stateRef.current.bots.some((b) => b.id === botId)) return
        const ackText = turn % 2 === 1 ? ackFor(text) : replyFor(turn, text)
        appendBotMessage(botId, { kind: 'text', text: ackText })
        if (!askQuestion) {
          setTypingFor(botId, false)
          return
        }
        schedule(750, () => {
          if (!stateRef.current.bots.some((b) => b.id === botId)) return
          const q = questionFor(text)
          appendBotMessage(botId, {
            kind: 'question',
            text: q.text,
            options: q.options,
            answered: false,
          })
          setTypingFor(botId, false)
        })
      })
    },
    [appendBotMessage, schedule, setTypingFor],
  )

  const answerQuestion = useCallback(
    (botId: string, questionId: string, raw: string) => {
      const text = raw.trim()
      if (!text) return
      if (!stateRef.current.bots.some((b) => b.id === botId)) return

      setState((prev) => {
        if (!prev.bots.some((b) => b.id === botId)) return prev
        const list = (prev.messages[botId] ?? []).map((m) =>
          m.id === questionId ? { ...m, answered: true } : m,
        )
        return {
          ...prev,
          messages: {
            ...prev.messages,
            [botId]: [...list, makeMessage(botId, 'user', text)],
          },
        }
      })

      setTypingFor(botId, true)
      schedule(900, () => {
        if (!stateRef.current.bots.some((b) => b.id === botId)) return
        appendBotMessage(botId, { kind: 'text', text: answerReplyFor(text) })
        setTypingFor(botId, false)
      })
    },
    [appendBotMessage, schedule, setTypingFor],
  )

  const createBot = useCallback((name: string, color: string) => {
    const id = uid('bot')
    const bot: Bot = { id, name, color, createdAt: Date.now() }
    setState((prev) => ({
      ...prev,
      bots: [...prev.bots, bot],
      messages: { ...prev.messages, [id]: [makeMessage(id, 'bot', greetingFor(name))] },
      flow: { ...prev.flow, [id]: { turn: 0 } },
      selectedBotId: id,
    }))
    setNewBotOpen(false)
    showToast(`已创建 ${name}`)
  }, [showToast])

  const deleteBot = useCallback((botId: string) => {
    setState((prev) => {
      const idx = prev.bots.findIndex((b) => b.id === botId)
      if (idx === -1) return prev
      const bots = prev.bots.filter((b) => b.id !== botId)
      const messages = { ...prev.messages }
      delete messages[botId]
      const flow = { ...prev.flow }
      delete flow[botId]
      let selectedBotId = prev.selectedBotId
      if (selectedBotId === botId) {
        selectedBotId = bots[Math.min(idx, bots.length - 1)]?.id ?? null
      }
      return { ...prev, bots, messages, flow, selectedBotId }
    })
    setTypingFor(botId, false)
    setBotToDelete(null)
    showToast('已删除 Bot（演示：未真正删除目录）')
  }, [setTypingFor, showToast])

  const resetDemo = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current.clear()
    clearState()
    setTyping({})
    setState(createSeedState())
    setResetOpen(false)
    showToast('已重置演示数据')
  }, [showToast])

  const selectedBot = state.bots.find((b) => b.id === state.selectedBotId) ?? null
  const selectedMessages = selectedBot ? state.messages[selectedBot.id] ?? [] : []

  return (
    <div className="stage">
      <div className="window">
        <Sidebar
          bots={state.bots}
          messages={state.messages}
          selectedBotId={state.selectedBotId}
          onSelect={selectBot}
          onNew={() => setNewBotOpen(true)}
          onRequestDelete={(bot) => setBotToDelete(bot)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <ChatPane
          bot={selectedBot}
          hasBots={state.bots.length > 0}
          messages={selectedMessages}
          typing={!!selectedBot && !!typing[selectedBot.id]}
          onSend={(text) => selectedBot && sendMessage(selectedBot.id, text)}
          onAnswer={(questionId, text) =>
            selectedBot && answerQuestion(selectedBot.id, questionId, text)
          }
          onNewBot={() => setNewBotOpen(true)}
          onAttach={() => showToast('附件功能计划在 M2 支持（演示占位）')}
        />
      </div>

      {newBotOpen && (
        <NewBotModal
          existingNames={state.bots.map((b) => b.name)}
          existingColors={state.bots.map((b) => b.color)}
          onCancel={() => setNewBotOpen(false)}
          onCreate={createBot}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onRequestReset={() => {
            setSettingsOpen(false)
            setResetOpen(true)
          }}
        />
      )}

      {botToDelete && (
        <ConfirmModal
          title={`删除 ${botToDelete.name}？`}
          body={
            <>
              <p>
                删除后将停止并关闭它的 hc 终端，并从列表里移除全部消息记录（演示中只移除本地数据）。
              </p>
              <p className="confirm-note">目录 ~/odela-workspace/{botToDelete.name} 也会被删除，此操作不可恢复。</p>
            </>
          }
          confirmLabel="删除 Bot"
          danger
          onCancel={() => setBotToDelete(null)}
          onConfirm={() => deleteBot(botToDelete.id)}
        />
      )}

      {resetOpen && (
        <ConfirmModal
          title="重置演示数据？"
          body={
            <p>将恢复预置的 Bot 与演示消息，你创建的 Bot 和聊天记录会被清空。</p>
          }
          confirmLabel="重置演示数据"
          onCancel={() => setResetOpen(false)}
          onConfirm={resetDemo}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
