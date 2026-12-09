import { create } from 'zustand'

import type {
  Message,
  Session,
  SessionSnapshot,
  HostUi,
  Tool,
  UiRequest,
  WorkspaceEvent,
} from '../workspace/types'

export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting'

export interface StreamingDraft {
  messageId: string
  turnId: string
  text: string
  thinking: string
}

interface ChatState {
  sessionId: string | null
  session: Session | null
  snapshotSeq: number
  lastSeq: number
  messages: Message[]
  tools: Tool[]
  uiRequests: UiRequest[]
  hostUi: HostUi
  hostNotice: { id: string; message: string; level: 'info' | 'warning' | 'error' } | null
  hostEditorText: string | null
  streaming: Record<string, StreamingDraft>
  activeTurnId: string | null
  connection: ConnectionStatus
  streamError: string | null
  snapshotError: string | null
  notice: string | null

  reset: (sessionId: string | null) => void
  hydrateSnapshot: (snapshot: SessionSnapshot) => void
  applyEvent: (event: WorkspaceEvent) => void
  setConnection: (connection: ConnectionStatus) => void
  setStreamError: (message: string | null) => void
  setSnapshotError: (message: string | null) => void
  setNotice: (message: string | null) => void
  setHostNotice: (notice: ChatState['hostNotice']) => void
  clearHostEditorText: () => void
}

const upsertMessage = (messages: Message[], message: Message): Message[] => {
  const index = messages.findIndex((item) => item.id === message.id)
  if (index === -1) return [...messages, message]
  const next = messages.slice()
  next[index] = message
  return next
}

const upsertTool = (tools: Tool[], tool: Tool): Tool[] => {
  const index = tools.findIndex((item) => item.id === tool.id)
  if (index === -1) return [...tools, tool]
  const next = tools.slice()
  next[index] = tool
  return next
}

const upsertRequest = (requests: UiRequest[], request: UiRequest): UiRequest[] => {
  const index = requests.findIndex((item) => item.id === request.id)
  if (index === -1) return [...requests, request]
  const next = requests.slice()
  next[index] = request
  return next
}

const initial = {
  sessionId: null,
  session: null,
  snapshotSeq: 0,
  lastSeq: 0,
  messages: [] as Message[],
  tools: [] as Tool[],
  uiRequests: [] as UiRequest[],
  hostUi: { statuses: {}, widgets: {} } as HostUi,
  hostNotice: null as ChatState['hostNotice'],
  hostEditorText: null as string | null,
  streaming: {} as Record<string, StreamingDraft>,
  activeTurnId: null as string | null,
  connection: 'idle' as ConnectionStatus,
  streamError: null as string | null,
  snapshotError: null as string | null,
  notice: null as string | null,
}

export const useChatStore = create<ChatState>((set, get) => ({
  ...initial,

  reset: (sessionId) => {
    const connection = get().connection
    set({ ...initial, sessionId, connection: connection === 'open' ? 'open' : 'connecting' })
  },

  hydrateSnapshot: (snapshot) => {
    const state = get()
    const sameSession = state.sessionId === null || state.sessionId === snapshot.session.id
    if (!sameSession) return
    if (snapshot.seq < state.lastSeq) return
    set({
      sessionId: snapshot.session.id,
      session: snapshot.session,
      snapshotSeq: snapshot.seq,
      lastSeq: Math.max(state.lastSeq, snapshot.seq),
      messages: snapshot.messages,
      tools: snapshot.tools,
      uiRequests: snapshot.uiRequests,
      hostUi: snapshot.hostUi ?? { statuses: {}, widgets: {} },
      activeTurnId: snapshot.activeTurnId ?? null,
      streaming: {},
      snapshotError: null,
    })
  },

  applyEvent: (event) => {
    const state = get()
    if (state.sessionId !== null && event.sessionId !== state.sessionId) return
    if (event.type !== 'session.snapshot' && event.seq <= state.lastSeq) return

    switch (event.type) {
      case 'session.snapshot': {
        const snapshot = event.snapshot
        set({
          sessionId: snapshot.session.id,
          session: snapshot.session,
          snapshotSeq: snapshot.seq,
          lastSeq: Math.max(event.seq, snapshot.seq, state.lastSeq),
          messages: snapshot.messages,
          tools: snapshot.tools,
          uiRequests: snapshot.uiRequests,
          hostUi: snapshot.hostUi ?? { statuses: {}, widgets: {} },
          activeTurnId: snapshot.activeTurnId ?? null,
          streaming: {},
          snapshotError: null,
        })
        return
      }
      case 'session.updated': {
        if (!state.session) return
        const session: Session = {
          ...state.session,
          ...(event.title === undefined ? {} : { title: event.title }),
          ...(event.model === undefined ? {} : { model: event.model }),
          ...(event.status === undefined ? {} : { status: event.status }),
          ...(event.status !== undefined && event.status !== 'blocked'
            ? { blocked: undefined }
            : {}),
          ...(event.blocked === undefined ? {} : { blocked: event.blocked }),
          ...(event.completionSeq === undefined ? {} : { completionSeq: event.completionSeq }),
          ...(event.seenSeq === undefined ? {} : { seenSeq: event.seenSeq }),
          ...(event.status !== undefined && event.status !== 'error' ? { error: undefined } : {}),
          ...(event.error === undefined ? {} : { error: event.error }),
        }
        set({
          session,
          ...(event.title === undefined ? {} : { hostUi: { ...state.hostUi, title: undefined } }),
          lastSeq: event.seq,
        })
        return
      }
      case 'message.delta': {
        const existing = state.streaming[event.messageId]
        const draft: StreamingDraft = {
          messageId: event.messageId,
          turnId: event.turnId,
          text: (existing?.text ?? '') + (event.part === 'text' ? event.delta : ''),
          thinking: (existing?.thinking ?? '') + (event.part === 'thinking' ? event.delta : ''),
        }
        set({
          streaming: { ...state.streaming, [event.messageId]: draft },
          lastSeq: event.seq,
        })
        return
      }
      case 'message.completed': {
        const streaming = { ...state.streaming }
        delete streaming[event.message.id]
        set({
          messages: upsertMessage(state.messages, event.message),
          streaming,
          lastSeq: event.seq,
        })
        return
      }
      case 'turn.started':
        set({ activeTurnId: event.turnId, lastSeq: event.seq })
        return
      case 'turn.settled':
        set({
          activeTurnId: state.activeTurnId === event.turnId ? null : state.activeTurnId,
          lastSeq: event.seq,
        })
        return
      case 'session.settled':
        set({ activeTurnId: null, lastSeq: event.seq })
        return
      case 'tool.started':
      case 'tool.updated':
      case 'tool.completed':
        set({
          tools: upsertTool(state.tools, event.tool),
          lastSeq: event.seq,
        })
        return
      case 'ui.requested':
        set({
          uiRequests: upsertRequest(state.uiRequests, event.request),
          lastSeq: event.seq,
        })
        return
      case 'ui.resolved':
        set({
          uiRequests: state.uiRequests.filter((request) => request.id !== event.requestId),
          lastSeq: event.seq,
        })
        return
      case 'ui.host': {
        const current = state.hostUi ?? { statuses: {}, widgets: {} }
        const hostUi: HostUi = {
          ...current,
          statuses: { ...(current.statuses ?? {}) },
          widgets: { ...(current.widgets ?? {}) },
        }
        if (event.method === 'setStatus' && event.statusKey) {
          if (event.statusText) {
            hostUi.statuses = { ...(hostUi.statuses ?? {}), [event.statusKey]: event.statusText }
          } else {
            delete hostUi.statuses?.[event.statusKey]
          }
        } else if (event.method === 'setWidget' && event.widgetKey) {
          if (event.widgetLines?.length) {
            hostUi.widgets = {
              ...(hostUi.widgets ?? {}),
              [event.widgetKey]: {
                lines: event.widgetLines,
                placement: event.widgetPlacement ?? 'aboveEditor',
              },
            }
          } else {
            delete hostUi.widgets?.[event.widgetKey]
          }
        } else if (event.method === 'setTitle') {
          hostUi.title = event.title || undefined
        }
        set({
          hostUi,
          ...(event.method === 'notify' && event.message
            ? {
                hostNotice: {
                  id: String(event.seq),
                  message: event.message,
                  level: event.level ?? 'info',
                },
              }
            : {}),
          ...(event.method === 'set_editor_text' && event.text
            ? { hostEditorText: event.text }
            : {}),
          lastSeq: event.seq,
        })
        return
      }
      case 'error':
        set({ notice: event.error.message, lastSeq: event.seq })
        return
    }
  },

  setConnection: (connection) => set({ connection }),
  setStreamError: (streamError) => set({ streamError }),
  setSnapshotError: (snapshotError) => set({ snapshotError }),
  setNotice: (notice) => set({ notice }),
  setHostNotice: (hostNotice) => set({ hostNotice }),
  clearHostEditorText: () => set({ hostEditorText: null }),
}))

/** Live rows ordered for rendering: settled messages plus in-flight drafts. */
export const selectChatRows = (state: ChatState) => ({
  messages: state.messages,
  streaming: state.streaming,
})
