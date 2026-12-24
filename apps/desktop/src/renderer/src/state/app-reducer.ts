import type { DaemonConnectionState, DesktopCapabilities } from '@shared/bridge'
import type { Bot, BotStatus, DaemonConfig, Message, SearchResult } from '@shared/protocol'
import type { Preferences } from '@shared/preferences'
import type { UpdaterState } from '@shared/updater'
import type { HerdrIntegrationStatus } from '@shared/herdr'
import type { AppState } from './app-state'
export type { AppState, SearchState } from './app-state'
export { initialAppState } from './app-state'

export type AppAction =
  | { type: 'connection/changed'; connection: DaemonConnectionState }
  | { type: 'load/started' }
  | { type: 'load/succeeded'; bots: Bot[] }
  | { type: 'load/failed'; error: string }
  | { type: 'messages/loading'; botId: string }
  | { type: 'messages/loaded'; botId: string; messages: Message[] }
  | { type: 'messages/contextLoaded'; botId: string; messages: Message[] }
  | { type: 'messages/failed'; botId: string; error: string }
  | { type: 'bot/selected'; botId: string | null }
  | { type: 'bot/created'; bot: Bot }
  | { type: 'bot/updated'; bot: Bot }
  | { type: 'bot/deleted'; botId: string }
  | { type: 'bot/status'; botId: string; status: BotStatus | null }
  | { type: 'bot/unread'; botId: string; unreadCount: number; lastReadMessageId: string | null }
  | { type: 'message/received'; botId: string; message: Message; questionId?: string }
  | { type: 'question/updated'; botId: string; question: Message }
  | { type: 'config/loading' }
  | { type: 'config/loaded'; config: DaemonConfig }
  | { type: 'config/failed'; error: string }
  | { type: 'preferences/loading' }
  | { type: 'preferences/loaded'; preferences: Preferences }
  | { type: 'preferences/failed'; error: string }
  | { type: 'capabilities/loaded'; capabilities: DesktopCapabilities }
  | { type: 'herdr/status'; status: HerdrIntegrationStatus }
  | { type: 'updater/state'; state: UpdaterState }
  | { type: 'search/started'; query: string }
  | { type: 'search/loaded'; query: string; result: SearchResult }
  | { type: 'search/failed'; query: string; error: string }
  | { type: 'search/cleared' }
  | { type: 'search/jumpStarted'; botId: string; messageId: string }
  | { type: 'search/jumpSucceeded'; botId: string; messageId: string; messages: Message[] }
  | { type: 'search/jumpFailed'; error: string }
  | { type: 'highlight/clear' }
  | { type: 'ui/openSettings' }

function withLastMessage(bots: Bot[], botId: string, message: Message): Bot[] {
  return bots.map((bot) => (bot.id === botId ? { ...bot, last_message: message } : bot))
}

function recordMessage(state: AppState, botId: string, message: Message, questionId?: string): AppState {
  const current = state.messages[botId] ?? []
  if (current.some((item) => item.id === message.id)) return state
  let next = [...current, message]
  const bots = withLastMessage(state.bots, botId, message)
  if (questionId) {
    next = next.map((item) =>
      item.id === questionId && item.kind === 'question' ? { ...item, answered: true } : item,
    )
  }
  return { ...state, bots, messages: { ...state.messages, [botId]: next } }
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'connection/changed':
      return { ...state, connection: action.connection }
    case 'load/started':
      return { ...state, loading: true, loadError: null }
    case 'load/succeeded': {
      const ids = new Set(action.bots.map((bot) => bot.id))
      const messages: Record<string, Message[]> = {}
      const messagesLoading: Record<string, boolean> = {}
      const messageLoadErrors: Record<string, string | null> = {}
      for (const [id, list] of Object.entries(state.messages)) if (ids.has(id)) messages[id] = list
      for (const [id, value] of Object.entries(state.messagesLoading)) {
        if (ids.has(id)) messagesLoading[id] = value
      }
      for (const [id, value] of Object.entries(state.messageLoadErrors)) {
        if (ids.has(id)) messageLoadErrors[id] = value
      }
      const selected =
        state.selectedBotId && ids.has(state.selectedBotId)
          ? state.selectedBotId
          : (action.bots[0]?.id ?? null)
      return {
        ...state,
        loaded: true,
        loading: false,
        loadError: null,
        bots: action.bots,
        selectedBotId: selected,
        messages,
        messagesLoading,
        messageLoadErrors,
      }
    }
    case 'load/failed':
      return { ...state, loading: false, loadError: action.error }
    case 'messages/loading':
      if (!state.bots.some((bot) => bot.id === action.botId)) return state
      return {
        ...state,
        messagesLoading: { ...state.messagesLoading, [action.botId]: true },
        messageLoadErrors: { ...state.messageLoadErrors, [action.botId]: null },
      }
    case 'messages/loaded': {
      const last = action.messages[action.messages.length - 1]
      const bots = state.bots.map((bot) =>
        bot.id === action.botId ? { ...bot, last_message: last ?? null } : bot,
      )
      return {
        ...state,
        bots,
        messages: { ...state.messages, [action.botId]: action.messages },
        messagesLoading: { ...state.messagesLoading, [action.botId]: false },
        messageLoadErrors: { ...state.messageLoadErrors, [action.botId]: null },
      }
    }
    case 'messages/contextLoaded':
      return {
        ...state,
        messages: { ...state.messages, [action.botId]: action.messages },
        messagesLoading: { ...state.messagesLoading, [action.botId]: false },
        messageLoadErrors: { ...state.messageLoadErrors, [action.botId]: null },
      }
    case 'messages/failed':
      return {
        ...state,
        messagesLoading: { ...state.messagesLoading, [action.botId]: false },
        messageLoadErrors: { ...state.messageLoadErrors, [action.botId]: action.error },
      }
    case 'bot/selected':
      if (action.botId !== null && !state.bots.some((bot) => bot.id === action.botId)) return state
      return { ...state, selectedBotId: action.botId }
    case 'bot/created':
    case 'bot/updated': {
      const exists = state.bots.some((bot) => bot.id === action.bot.id)
      const bots = exists
        ? state.bots.map((bot) => (bot.id === action.bot.id ? action.bot : bot))
        : [...state.bots, action.bot]
      return {
        ...state,
        bots,
        selectedBotId: state.selectedBotId ?? action.bot.id,
      }
    }
    case 'bot/deleted': {
      const index = state.bots.findIndex((bot) => bot.id === action.botId)
      if (index === -1) return state
      const bots = state.bots.filter((bot) => bot.id !== action.botId)
      const messages = { ...state.messages }
      delete messages[action.botId]
      const messagesLoading = { ...state.messagesLoading }
      delete messagesLoading[action.botId]
      const messageLoadErrors = { ...state.messageLoadErrors }
      delete messageLoadErrors[action.botId]
      let selectedBotId = state.selectedBotId
      if (selectedBotId === action.botId) {
        selectedBotId = bots[Math.min(index, bots.length - 1)]?.id ?? null
      }
      return { ...state, bots, messages, messagesLoading, messageLoadErrors, selectedBotId }
    }
    case 'bot/status':
      return {
        ...state,
        bots: state.bots.map((bot) =>
          bot.id === action.botId ? { ...bot, status: action.status } : bot,
        ),
      }
    case 'bot/unread':
      return {
        ...state,
        bots: state.bots.map((bot) =>
          bot.id === action.botId
            ? { ...bot, unread_count: action.unreadCount, last_read_message_id: action.lastReadMessageId }
            : bot,
        ),
      }
    case 'message/received':
      if (!state.bots.some((bot) => bot.id === action.botId)) return state
      return recordMessage(state, action.botId, action.message, action.questionId)
    case 'question/updated': {
      const current = state.messages[action.botId]
      if (!current) return state
      return {
        ...state,
        messages: {
          ...state.messages,
          [action.botId]: current.map((item) =>
            item.id === action.question.id ? action.question : item,
          ),
        },
      }
    }
    case 'config/loading':
      return { ...state, configLoading: true, configError: null }
    case 'config/loaded':
      return { ...state, config: action.config, configLoading: false, configError: null }
    case 'config/failed':
      return { ...state, configLoading: false, configError: action.error }
    case 'preferences/loading':
      return { ...state, preferencesLoading: true, preferencesError: null }
    case 'preferences/loaded':
      return { ...state, preferences: action.preferences, preferencesLoading: false, preferencesError: null }
    case 'preferences/failed':
      return { ...state, preferencesLoading: false, preferencesError: action.error }
    case 'capabilities/loaded':
      return {
        ...state,
        capabilities: action.capabilities,
        herdrStatus: action.capabilities.herdrStatus,
      }
    case 'herdr/status':
      return { ...state, herdrStatus: action.status }
    case 'updater/state':
      return { ...state, updater: action.state }
    case 'search/started':
      return {
        ...state,
        search: { ...state.search, query: action.query, loading: true, error: null, jumpError: null },
      }
    case 'search/loaded':
      return {
        ...state,
        search: { ...state.search, query: action.query, loading: false, error: null, result: action.result },
      }
    case 'search/failed':
      return {
        ...state,
        search: { ...state.search, query: action.query, loading: false, error: action.error, result: null },
      }
    case 'search/cleared':
      return {
        ...state,
        search: {
          ...state.search,
          query: '',
          loading: false,
          error: null,
          result: null,
          jumpError: null,
          pendingJump: null,
        },
      }
    case 'search/jumpStarted':
      return {
        ...state,
        search: {
          ...state.search,
          jumpLoading: true,
          jumpError: null,
          pendingJump: { botId: action.botId, messageId: action.messageId },
        },
      }
    case 'search/jumpSucceeded':
      return {
        ...state,
        selectedBotId: action.botId,
        messages: { ...state.messages, [action.botId]: action.messages },
        messagesLoading: { ...state.messagesLoading, [action.botId]: false },
        highlight: { botId: action.botId, messageId: action.messageId },
        search: { ...state.search, jumpLoading: false, jumpError: null, pendingJump: null },
      }
    case 'search/jumpFailed':
      return { ...state, search: { ...state.search, jumpLoading: false, jumpError: action.error } }
    case 'highlight/clear':
      return { ...state, highlight: null }
    case 'ui/openSettings':
      return { ...state, openSettingsTick: state.openSettingsTick + 1 }
    default:
      return state
  }
}
