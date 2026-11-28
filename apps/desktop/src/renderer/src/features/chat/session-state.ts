import type {
  WorkspaceEvent,
  WorkspaceMessage,
  WorkspaceSlashCommand,
  WorkspaceSnapshot,
  WorkspaceSubagent,
  WorkspaceTool,
  WorkspaceUiRequest
} from '@shared/protocol'

export interface CommandOutputState {
  id: string
  text: string
  status?: 'completed' | 'cancelled' | 'error'
  error?: string
}

export interface StreamingMessage {
  text: string
  thinking: string
  turnId: string
}

export interface ChatState {
  snapshot: WorkspaceSnapshot | null
  messages: WorkspaceMessage[]
  tools: Record<string, WorkspaceTool>
  subagents: WorkspaceSubagent[]
  commandOutputs: CommandOutputState[]
  streaming: Record<string, StreamingMessage>
  uiRequests: WorkspaceUiRequest[]
  commands: WorkspaceSlashCommand[]
  queue: { steering: string[]; followUp: string[] }
  running: boolean
  activeTurnId?: string
  error?: string
}

export const emptyChatState: ChatState = {
  snapshot: null,
  messages: [],
  tools: {},
  subagents: [],
  commandOutputs: [],
  streaming: {},
  uiRequests: [],
  commands: [],
  queue: { steering: [], followUp: [] },
  running: false
}

export function fromSnapshot(snapshot: WorkspaceSnapshot): ChatState {
  const tools: Record<string, WorkspaceTool> = {}
  for (const tool of snapshot.tools ?? []) tools[tool.id] = tool

  return {
    snapshot,
    messages: snapshot.messages ?? [],
    tools,
    subagents: snapshot.subagents ?? [],
    commandOutputs: [],
    streaming: {},
    uiRequests: snapshot.uiRequests ?? [],
    commands: snapshot.commands ?? [],
    queue: { steering: [], followUp: [] },
    running: Boolean(snapshot.activeTurnId),
    activeTurnId: snapshot.activeTurnId,
    error: undefined
  }
}

export function applyEvent(state: ChatState, event: WorkspaceEvent): ChatState {
  if (state.snapshot && event.sessionId !== state.snapshot.session.id) return state

  switch (event.type) {
    case 'session.snapshot':
      return fromSnapshot(event.snapshot)

    case 'turn.started':
      return {
        ...state,
        running: true,
        activeTurnId: event.turnId,
        error: undefined
      }

    case 'turn.settled':
      return {
        ...state,
        running: false,
        activeTurnId: undefined,
        error:
          event.status === 'failed'
            ? (event.error?.message ?? 'Turn failed')
            : state.error
      }

    case 'session.settled':
      return { ...state, running: false, activeTurnId: undefined }

    case 'message.delta': {
      const current = state.streaming[event.messageId] ?? {
        text: '',
        thinking: '',
        turnId: event.turnId
      }
      return {
        ...state,
        streaming: {
          ...state.streaming,
          [event.messageId]: {
            ...current,
            [event.part]:
              event.part === 'text'
                ? current.text + event.delta
                : current.thinking + event.delta
          }
        }
      }
    }

    case 'message.completed': {
      const streaming = { ...state.streaming }
      delete streaming[event.message.id]
      const index = state.messages.findIndex((message) => message.id === event.message.id)
      const messages =
        index === -1
          ? [...state.messages, event.message]
          : state.messages.map((message, i) => (i === index ? event.message : message))
      return { ...state, messages, streaming }
    }

    case 'tool.started':
    case 'tool.updated':
    case 'tool.completed':
      return { ...state, tools: { ...state.tools, [event.tool.id]: event.tool } }

    case 'ui.requested':
      return {
        ...state,
        uiRequests: state.uiRequests.some((request) => request.id === event.request.id)
          ? state.uiRequests
          : [...state.uiRequests, event.request]
      }

    case 'ui.resolved':
      return {
        ...state,
        uiRequests: state.uiRequests.filter((request) => request.id !== event.requestId)
      }

    case 'subagent.updated': {
      const index = state.subagents.findIndex((agent) => agent.id === event.subagent.id)
      const subagents =
        index === -1
          ? [...state.subagents, event.subagent]
          : state.subagents.map((agent, i) => (i === index ? event.subagent : agent))
      return { ...state, subagents }
    }

    case 'command.output': {
      const id = event.requestId ?? `command-output-${event.seq}`
      const index = state.commandOutputs.findIndex((item) => item.id === id)
      const commandOutputs = [...state.commandOutputs]
      if (index === -1) commandOutputs.push({ id, text: event.text })
      else commandOutputs[index] = { ...commandOutputs[index], text: commandOutputs[index].text + event.text }
      return { ...state, commandOutputs }
    }

    case 'command.completed': {
      const id = event.requestId
      return {
        ...state,
        commandOutputs: state.commandOutputs.map((item) =>
          item.id === id ? { ...item, status: event.status, error: event.message } : item
        )
      }
    }

    case 'commands.updated':
      return { ...state, commands: event.commands }

    case 'queue.updated':
      return { ...state, queue: { steering: event.steering, followUp: event.followUp } }

    case 'session.updated':
      if (!state.snapshot) return state
      return {
        ...state,
        snapshot: {
          ...state.snapshot,
          session: {
            ...state.snapshot.session,
            ...(event.model ? { model: event.model } : {}),
            ...(event.title ? { title: event.title } : {})
          },
          state: event.thinkingLevel
            ? { ...(state.snapshot.state ?? {}), thinkingLevel: event.thinkingLevel }
            : state.snapshot.state
        }
      }

    case 'error':
      return { ...state, error: event.error.message }

    default:
      return state
  }
}

export interface DisplayMessage {
  message: WorkspaceMessage
  streaming: boolean
}

export function displayMessages(state: ChatState): DisplayMessage[] {
  const known = new Set(state.messages.map((message) => message.id))
  const pending: DisplayMessage[] = Object.entries(state.streaming)
    .filter(([id]) => !known.has(id))
    .map(([id, stream]) => ({
      streaming: true,
      message: {
        id,
        sessionId: state.snapshot?.session.id ?? '',
        turnId: stream.turnId,
        role: 'assistant',
        parts: [
          ...(stream.thinking
            ? [{ id: `${id}-thinking`, type: 'thinking' as const, text: stream.thinking }]
            : []),
          ...(stream.text ? [{ id: `${id}-text`, type: 'text' as const, text: stream.text }] : [])
        ],
        createdAt: new Date().toISOString()
      }
    }))

  return [
    ...state.messages
      .filter((message) => message.role !== 'tool')
      .map((message) => ({ message, streaming: false })),
    ...pending
  ]
}
