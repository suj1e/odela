import { splitPromptAttachments } from './prompt-attachments'
import type {
  WorkspaceCompaction,
  WorkspaceCompactionRetry,
  WorkspaceEvent,
  WorkspaceMessage,
  WorkspaceRetryState,
  WorkspaceShellExecution,
  WorkspaceSlashCommand,
  WorkspaceSnapshot,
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
  /** The part currently appending tokens. Tool/UI waits suspend stream indicators. */
  activePart?: 'text' | 'thinking'
}

export interface LiveCompaction {
  phase: 'started' | 'ended'
  compaction: WorkspaceCompaction
  seq: number
}

export interface ChatState {
  snapshot: WorkspaceSnapshot | null
  messages: WorkspaceMessage[]
  tools: Record<string, WorkspaceTool>
  shells: WorkspaceShellExecution[]
  commandOutputs: CommandOutputState[]
  streaming: Record<string, StreamingMessage>
  thinkingStartedAt: Record<string, number>
  thinkingDurations: Record<string, number>
  uiRequests: WorkspaceUiRequest[]
  commands: WorkspaceSlashCommand[]
  queue: { steering: string[]; followUp: string[] }
  running: boolean
  activeTurnId?: string
  error?: string
  liveCompaction?: LiveCompaction | null
  compactionRetry?: WorkspaceCompactionRetry | null
  retry?: WorkspaceRetryState | null
}

export const emptyChatState: ChatState = {
  snapshot: null,
  messages: [],
  tools: {},
  shells: [],
  commandOutputs: [],
  streaming: {},
  thinkingStartedAt: {},
  thinkingDurations: {},
  uiRequests: [],
  commands: [],
  queue: { steering: [], followUp: [] },
  running: false,
  liveCompaction: null,
  compactionRetry: null,
  retry: null
}

export const TURN_FAILED_ERROR_KEY = 'chat.errors.turnFailed'

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function snapshotQueue(snapshot: WorkspaceSnapshot): { steering: string[]; followUp: string[] } {
  const queued = snapshot.state?.queuedMessages
  return {
    steering: stringList(queued?.steering),
    followUp: stringList(queued?.followUp)
  }
}

export function fromSnapshot(snapshot: WorkspaceSnapshot): ChatState {
  const tools: Record<string, WorkspaceTool> = {}
  for (const tool of snapshot.tools ?? []) tools[tool.id] = tool

  return {
    snapshot,
    messages: snapshot.messages ?? [],
    tools,
    shells: snapshot.shells ?? [],
    commandOutputs: [],
    streaming: {},
    thinkingStartedAt: {},
    thinkingDurations: {},
    uiRequests: snapshot.uiRequests ?? [],
    commands: snapshot.commands ?? [],
    queue: snapshotQueue(snapshot),
    running: Boolean(snapshot.activeTurnId),
    activeTurnId: snapshot.activeTurnId,
    error: undefined,
    liveCompaction: null,
    compactionRetry: null,
    retry: snapshot.state?.retry?.active ? snapshot.state.retry : null
  }
}

function suspendStream(
  streaming: Record<string, StreamingMessage>
): Record<string, StreamingMessage> {
  if (!Object.values(streaming).some((stream) => stream.activePart !== undefined)) return streaming
  return Object.fromEntries(
    Object.entries(streaming).map(([id, stream]) => [id, { ...stream, activePart: undefined }])
  )
}

export function applyEvent(state: ChatState, event: WorkspaceEvent): ChatState {
  if (state.snapshot && event.sessionId !== state.snapshot.session.id) return state

  switch (event.type) {
    case 'session.snapshot':
      return fromSnapshot(event.snapshot)

    case 'compaction.updated':
      return {
        ...state,
        liveCompaction: {
          phase: event.phase,
          compaction: event.compaction,
          seq: event.seq
        },
        compactionRetry: null
      }

    case 'compaction.retry':
      return { ...state, compactionRetry: event.retry }

    case 'retry.updated':
      return { ...state, retry: event.retry.active ? event.retry : null }

    case 'turn.started':
      return {
        ...state,
        running: true,
        activeTurnId: event.turnId,
        error: undefined,
        retry: null
      }

    case 'turn.settled':
      return {
        ...state,
        running: false,
        activeTurnId: undefined,
        retry: null,
        error:
          event.status === 'failed'
            ? (event.error?.message ?? TURN_FAILED_ERROR_KEY)
            : state.error
      }

    case 'session.settled':
      return { ...state, running: false, activeTurnId: undefined, retry: null }

    case 'message.delta': {
      const current = state.streaming[event.messageId] ?? {
        text: '',
        thinking: '',
        turnId: event.turnId
      }
      let thinkingStartedAt = state.thinkingStartedAt
      let thinkingDurations = state.thinkingDurations
      if (event.part === 'thinking' && thinkingStartedAt[event.messageId] === undefined) {
        thinkingStartedAt = { ...thinkingStartedAt, [event.messageId]: Date.now() }
      }
      if (event.part === 'text' && thinkingStartedAt[event.messageId] !== undefined) {
        const started = thinkingStartedAt[event.messageId]
        thinkingDurations = {
          ...thinkingDurations,
          [event.messageId]: Math.max(1, Math.round((Date.now() - started) / 1000))
        }
        thinkingStartedAt = { ...thinkingStartedAt }
        delete thinkingStartedAt[event.messageId]
      }
      return {
        ...state,
        thinkingStartedAt,
        thinkingDurations,
        streaming: {
          ...state.streaming,
          [event.messageId]: {
            ...current,
            activePart: event.part,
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
      let thinkingStartedAt = state.thinkingStartedAt
      let thinkingDurations = state.thinkingDurations
      const started = thinkingStartedAt[event.message.id]
      if (started !== undefined) {
        thinkingDurations = {
          ...thinkingDurations,
          [event.message.id]: Math.max(1, Math.round((Date.now() - started) / 1000))
        }
        thinkingStartedAt = { ...thinkingStartedAt }
        delete thinkingStartedAt[event.message.id]
      }
      const index = state.messages.findIndex((message) => message.id === event.message.id)
      const messages =
        index === -1
          ? [...state.messages, event.message]
          : state.messages.map((message, i) => (i === index ? event.message : message))
      return { ...state, messages, streaming, thinkingStartedAt, thinkingDurations }
    }

    case 'tool.started':
    case 'tool.updated':
    case 'tool.completed':
      return {
        ...state,
        streaming: suspendStream(state.streaming),
        tools: { ...state.tools, [event.tool.id]: event.tool }
      }

    case 'ui.requested':
      return {
        ...state,
        streaming: suspendStream(state.streaming),
        uiRequests: state.uiRequests.some((request) => request.id === event.request.id)
          ? state.uiRequests
          : [...state.uiRequests, event.request]
      }

    case 'ui.resolved':
      return {
        ...state,
        uiRequests: state.uiRequests.filter((request) => request.id !== event.requestId)
      }

    case 'command.output': {
      if (/^\s*toolCommands\s*:/i.test(event.text.trimStart())) return state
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
      return {
        ...state,
        queue: {
          steering: stringList(event.steering),
          followUp: stringList(event.followUp)
        }
      }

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
  streamingText: boolean
  streamingThinking: boolean
  thinkingDuration?: number
}

export function displayMessages(state: ChatState): DisplayMessage[] {
  const known = new Set(state.messages.map((message) => message.id))
  const pending: DisplayMessage[] = Object.entries(state.streaming)
    .filter(([id]) => !known.has(id))
    .map(([id, stream]) => ({
      streaming: true,
      streamingText: stream.activePart === 'text',
      streamingThinking: stream.activePart === 'thinking',
      thinkingDuration: state.thinkingDurations[id],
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
      .map((message) => ({
        message,
        streaming: false,
        streamingText: false,
        streamingThinking: false,
        thinkingDuration: state.thinkingDurations[message.id]
      })),
    ...pending
  ]
}

/** Builds composer recall history without the harness-facing file blocks. */
export function promptHistoryFromMessages(
  messages: Array<{ message: WorkspaceMessage }>
): string[] {
  return messages
    .map(({ message }) =>
      (message.parts ?? [])
        .filter((part) => part.type === 'text')
        .map((part) => splitPromptAttachments(part.text ?? '').text)
        .join('\n')
        .trim()
    )
    .filter(Boolean)
    .reverse()
}
