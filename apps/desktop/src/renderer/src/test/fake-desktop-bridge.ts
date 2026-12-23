import type { DesktopBridge } from '@/bridge/desktop-bridge'
import type { BridgeEvent } from '@shared/bridge'
import type {
  AnswerInput,
  AnswerResult,
  Bot,
  BotSuggestion,
  CreateBotInput,
  DaemonConfig,
  ListMessagesInput,
  Message,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
} from '@shared/protocol'
import { vi } from 'vitest'

export const sampleBot = (id: string, name: string, status: Bot['status'] = 'idle'): Bot => ({
  id,
  name,
  color: '#3ecf9a',
  workspace: `/home/me/odela-workspace/${name}`,
  agent: 'pi',
  terminal_ref: 't7',
  created_at: '2026-12-23T08:00:00.000Z',
  status,
  last_message: null,
})

export const sampleMessage = (
  id: string,
  role: Message['role'] = 'bot',
  extra: Partial<Message> = {},
): Message => ({
  id,
  ts: '2026-12-23T08:01:00.000Z',
  role,
  kind: 'text',
  text: id,
  ...extra,
})

export function createFakeBridge(overrides: Partial<DesktopBridge> = {}) {
  const listeners = new Set<(event: BridgeEvent) => void>()
  const emit = (event: BridgeEvent) => {
    for (const listener of listeners) listener(event)
  }
  const bridge: DesktopBridge = {
    desktopInfo: vi.fn(async () => ({ version: '0.1.0', platform: 'linux' })),
    connectionStatus: vi.fn(async () => ({ state: 'connected' as const })),
    reconnect: vi.fn(async () => undefined),
    configGet: vi.fn(async (): Promise<DaemonConfig> => ({
      default_agent: 'pi',
      workspace_root: '/home/me/odela-workspace',
      data_dir: '/home/me/.odela',
    })),
    listBots: vi.fn(async () => [] as Bot[]),
    suggestBot: vi.fn(async (_input: SuggestBotInput): Promise<BotSuggestion> => ({
      name: 'nimbus',
      color: '#9b5cf6',
      workspace: '/home/me/odela-workspace/nimbus',
    })),
    createBot: vi.fn(async (input: CreateBotInput) => sampleBot('b_new', input.name ?? 'random')),
    deleteBot: vi.fn(async () => undefined),
    listMessages: vi.fn(async (_input: ListMessagesInput) => [] as Message[]),
    sendToBot: vi.fn(async (input: SendToBotInput): Promise<SendToBotResult> => ({
      message: sampleMessage('m_sent', 'user', { text: input.text }),
      delivered: true,
    })),
    answer: vi.fn(async (input: AnswerInput): Promise<AnswerResult> => ({
      question: sampleMessage(input.messageId, 'bot', {
        kind: 'question',
        options: ['A'],
        answered: true,
      }),
      message: sampleMessage('m_answer', 'user', { text: input.text }),
      delivered: true,
    })),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    ...overrides,
  }
  return { bridge, emit }
}
