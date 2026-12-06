import { z } from 'zod'

/**
 * MVP subset of `contracts/workspace/v1`.
 *
 * Only the frames the mobile client sends or renders are modelled here. The
 * desktop protocol remains the source of truth; anything this file does not
 * know about parses as an unknown event and is ignored rather than guessed at.
 */
export const PROTOCOL_VERSION = '1' as const

const protocolVersion = z.literal(PROTOCOL_VERSION)

export const SessionStatusSchema = z.enum(['idle', 'working', 'done', 'blocked', 'error'])
export type SessionStatus = z.infer<typeof SessionStatusSchema>

export const SessionBlockedSchema = z.object({
  kind: z.enum(['permission', 'question', 'auth']),
  message: z.string().optional(),
})
export type SessionBlocked = z.infer<typeof SessionBlockedSchema>

export const WorkspaceErrorSchema = z.object({
  code: z.string(),
  message: z.string().min(1),
  retryable: z.boolean(),
  harnessId: z.string().optional(),
  sessionId: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
})
export type WorkspaceErrorPayload = z.infer<typeof WorkspaceErrorSchema>

export const SessionSchema = z.object({
  id: z.string().min(1),
  harnessId: z.string().min(1),
  cwd: z.string().min(1),
  model: z.string().optional(),
  title: z.string().optional(),
  status: SessionStatusSchema,
  createdAt: z.string().min(1),
  lastSeq: z.number().int().nonnegative(),
  approvalMode: z.string().optional(),
  archived: z.boolean().optional(),
  blocked: SessionBlockedSchema.optional(),
  connected: z.boolean(),
  completionSeq: z.number().int().nonnegative(),
  seenSeq: z.number().int().nonnegative(),
  error: WorkspaceErrorSchema.optional(),
})
export type Session = z.infer<typeof SessionSchema>

export const InlineImageSchema = z.object({
  data: z.string().min(1),
  mimeType: z.string().min(1),
  alt: z.string().optional(),
})
export type InlineImage = z.infer<typeof InlineImageSchema>

export const MessagePartSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['text', 'thinking', 'tool', 'image']),
  text: z.string().optional(),
  toolCallId: z.string().optional(),
  toolName: z.string().optional(),
  toolArgs: z.string().optional(),
  narration: z.boolean().optional(),
  image: InlineImageSchema.optional(),
})
export type MessagePart = z.infer<typeof MessagePartSchema>

export const MessageSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  turnId: z.string().optional(),
  role: z.enum(['user', 'assistant', 'tool', 'system']),
  parts: z.array(MessagePartSchema),
  createdAt: z.string().min(1),
})
export type Message = z.infer<typeof MessageSchema>

export const ToolStatusSchema = z.enum(['running', 'completed', 'failed', 'cancelled'])
export type ToolStatus = z.infer<typeof ToolStatusSchema>

export const ToolSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  turnId: z.string().optional(),
  name: z.string().min(1),
  status: ToolStatusSchema,
  input: z.record(z.string(), z.unknown()).optional(),
  intent: z.string().optional(),
  result: z.record(z.string(), z.unknown()).optional(),
  partialResult: z.record(z.string(), z.unknown()).optional(),
  images: z.array(InlineImageSchema).optional(),
  startedAt: z.string().min(1),
  completedAt: z.string().optional(),
})
export type Tool = z.infer<typeof ToolSchema>

export const UiOptionSchema = z.object({
  value: z.string().min(1),
  label: z.string().min(1),
  description: z.string().optional(),
  preview: z.string().optional(),
})
export type UiOption = z.infer<typeof UiOptionSchema>

export const UiQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  header: z.string().optional(),
  options: z.array(UiOptionSchema).min(1),
  multiple: z.boolean().optional(),
  recommended: z.number().int().nonnegative().optional(),
})
export type UiQuestion = z.infer<typeof UiQuestionSchema>

export const UiFormFieldSchema = z.object({
  name: z.string().min(1),
  label: z.string().optional(),
  type: z.enum(['text', 'textarea', 'select', 'radio', 'checkbox', 'hidden']),
  inputType: z.string().optional(),
  required: z.boolean().optional(),
  disabled: z.boolean().optional(),
  multiple: z.boolean().optional(),
  placeholder: z.string().optional(),
  value: z.string().optional(),
  options: z
    .array(
      z.object({
        value: z.string().min(1),
        label: z.string().optional(),
        checked: z.boolean().optional(),
        disabled: z.boolean().optional(),
      }),
    )
    .optional(),
  rows: z.number().int().positive().optional(),
})
export type UiFormField = z.infer<typeof UiFormFieldSchema>

export const UiMethodSchema = z.enum([
  'select',
  'confirm',
  'input',
  'editor',
  'ask',
  'form',
  'open_url',
])
export type UiMethod = z.infer<typeof UiMethodSchema>

export const UiRequestSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  turnId: z.string().optional(),
  method: UiMethodSchema,
  kind: z.enum(['approval', 'question']).optional(),
  required: z.boolean().optional(),
  secret: z.boolean().optional(),
  multiple: z.boolean().optional(),
  title: z.string().min(1),
  message: z.string().optional(),
  url: z.string().optional(),
  options: z.array(UiOptionSchema).optional(),
  questions: z.array(UiQuestionSchema).optional(),
  fields: z.array(UiFormFieldSchema).optional(),
  defaultValue: z.string().optional(),
  timeoutMs: z.number().int().nonnegative().optional(),
  createdAt: z.string().min(1),
})
export type UiRequest = z.infer<typeof UiRequestSchema>

export type UiAnswer =
  | { value: string }
  | { confirmed: boolean }
  | {
      answers: Array<{ id: string; selectedOptions: string[]; customInput?: string }>
    }
  | { cancelled: boolean; timedOut?: boolean }
  | { data: Record<string, string | string[] | boolean> }

export const SessionStateSchema = z.object({
  model: z.string().optional(),
  thinkingLevel: z.string().optional(),
  contextUsage: z
    .object({
      tokens: z.number(),
      contextWindow: z.number(),
      percent: z.number(),
    })
    .optional(),
  todoPhases: z.array(z.string()).optional(),
  isCompacting: z.boolean().optional(),
})
export type SessionState = z.infer<typeof SessionStateSchema>

export const SessionSnapshotSchema = z.object({
  session: SessionSchema,
  seq: z.number().int().nonnegative(),
  messages: z.array(MessageSchema).nullish().transform((value) => value ?? []),
  tools: z.array(ToolSchema).nullish().transform((value) => value ?? []),
  uiRequests: z.array(UiRequestSchema).nullish().transform((value) => value ?? []),
  activeTurnId: z.string().optional(),
  state: SessionStateSchema.optional(),
})
export type SessionSnapshot = z.infer<typeof SessionSnapshotSchema>

/** Outgoing command bodies; ids and protocolVersion are added by the client. */
export type CommandInput =
  | { type: 'session.list'; cwd?: string }
  | { type: 'harness.list' }
  | { type: 'workspace.dirs'; path?: string }
  | { type: 'workspace.mkdir'; path: string; name: string }
  | { type: 'session.open'; harnessId: string; cwd: string; model?: string }
  | { type: 'session.get'; sessionId: string }
  | { type: 'session.seen'; sessionId: string; completionSeq: number }
  | { type: 'prompt'; sessionId: string; text: string }
  | { type: 'abort'; sessionId: string; turnId?: string }
  | {
      type: 'ui.response'
      sessionId: string
      requestId: string
      action: 'submit' | 'cancel'
      answer?: UiAnswer
    }

export type WorkspaceCommand = CommandInput & {
  id: string
  protocolVersion: typeof PROTOCOL_VERSION
}

export const ResponseSchema = z.object({
  id: z.string().min(1),
  ok: z.boolean(),
  protocolVersion: z.string().optional(),
  result: z.unknown().optional(),
  error: WorkspaceErrorSchema.optional(),
})
export type WorkspaceResponse = z.infer<typeof ResponseSchema>

export const SessionListResultSchema = z.object({
  sessions: z.array(SessionSchema),
})
export type SessionListResult = z.infer<typeof SessionListResultSchema>

export const HarnessSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  installed: z.boolean(),
  version: z.string().optional(),
})
export type HarnessSummary = z.infer<typeof HarnessSummarySchema>

export const HarnessListResultSchema = z.object({
  harnesses: z.array(HarnessSummarySchema),
})
export type HarnessListResult = z.infer<typeof HarnessListResultSchema>

export const DirectoryEntrySchema = z.object({
  name: z.string().min(1),
  path: z.string().min(1),
})
export type DirectoryEntry = z.infer<typeof DirectoryEntrySchema>

export const DirectoryListResultSchema = z.object({
  path: z.string().min(1),
  parent: z.string().nullable(),
  entries: z.array(DirectoryEntrySchema),
})
export type DirectoryListResult = z.infer<typeof DirectoryListResultSchema>

export const DirectoryCreatedResultSchema = z.object({
  path: z.string().min(1),
})
export type DirectoryCreatedResult = z.infer<typeof DirectoryCreatedResultSchema>

export const SessionGetResultSchema = z.object({
  snapshot: SessionSnapshotSchema,
})
export type SessionGetResult = z.infer<typeof SessionGetResultSchema>

export const SessionOpenResultSchema = z.object({
  session: SessionSchema,
})
export type SessionOpenResult = z.infer<typeof SessionOpenResultSchema>

const BaseEvent = {
  type: z.string().min(1),
  protocolVersion: z.string().optional(),
  seq: z.number().int().nonnegative(),
  sessionId: z.string().min(1),
}

export const SessionSnapshotEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('session.snapshot'),
  snapshot: SessionSnapshotSchema,
})

export const SessionUpdatedEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('session.updated'),
  title: z.string().optional(),
  model: z.string().optional(),
  thinkingLevel: z.string().optional(),
  status: SessionStatusSchema.optional(),
  blocked: SessionBlockedSchema.optional(),
  completionSeq: z.number().int().nonnegative().optional(),
  seenSeq: z.number().int().nonnegative().optional(),
  error: WorkspaceErrorSchema.optional(),
})

export const MessageDeltaEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('message.delta'),
  turnId: z.string().min(1),
  messageId: z.string().min(1),
  part: z.enum(['text', 'thinking']),
  delta: z.string(),
})

export const MessageCompletedEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('message.completed'),
  message: MessageSchema,
})

export const TurnStartedEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('turn.started'),
  turnId: z.string().min(1),
  requestId: z.string().optional(),
  startedAt: z.string().optional(),
})

export const TurnSettledEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('turn.settled'),
  turnId: z.string().min(1),
  status: z.enum(['completed', 'aborted', 'failed']),
  error: WorkspaceErrorSchema.optional(),
})

export const SessionSettledEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('session.settled'),
  reason: z.enum(['idle', 'aborted', 'error', 'shutdown']),
})

export const ToolEventSchema = z.object({
  ...BaseEvent,
  type: z.enum(['tool.started', 'tool.updated', 'tool.completed']),
  tool: ToolSchema,
})

export const UiRequestedEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('ui.requested'),
  request: UiRequestSchema,
})

export const UiResolvedEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('ui.resolved'),
  requestId: z.string().min(1),
  resolution: z.enum(['answered', 'cancelled', 'timeout', 'default']),
  answer: z.record(z.string(), z.unknown()).optional(),
})

export const ErrorEventSchema = z.object({
  ...BaseEvent,
  type: z.literal('error'),
  turnId: z.string().optional(),
  error: WorkspaceErrorSchema,
})

export const WorkspaceEventSchema = z.discriminatedUnion('type', [
  SessionSnapshotEventSchema,
  SessionUpdatedEventSchema,
  MessageDeltaEventSchema,
  MessageCompletedEventSchema,
  TurnStartedEventSchema,
  TurnSettledEventSchema,
  SessionSettledEventSchema,
  ToolEventSchema,
  UiRequestedEventSchema,
  UiResolvedEventSchema,
  ErrorEventSchema,
])
export type WorkspaceEvent = z.infer<typeof WorkspaceEventSchema>

/** Minimal envelope used to notice events this client does not render yet. */
const EventEnvelopeSchema = z.object({
  type: z.string().min(1),
  seq: z.number().int().nonnegative(),
  sessionId: z.string().min(1),
})

export const parseEvent = (raw: unknown): WorkspaceEvent | null => {
  if (typeof raw !== 'object' || raw === null) return null
  if (!EventEnvelopeSchema.safeParse(raw).success) return null
  const result = WorkspaceEventSchema.safeParse(raw)
  return result.success ? result.data : null
}

export const parseEventSessionId = (raw: unknown): string | null => {
  if (typeof raw !== 'object' || raw === null) return null
  const result = EventEnvelopeSchema.safeParse(raw)
  return result.success ? result.data.sessionId : null
}
