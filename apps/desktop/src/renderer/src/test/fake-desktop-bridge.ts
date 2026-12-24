import type { DesktopBridge } from '@/bridge/desktop-bridge'
import type { BridgeEvent } from '@shared/bridge'
import type {
  AnswerInput,
  AnswerResult,
  Attachment,
  Bot,
  BotSuggestion,
  CreateBotInput,
  DaemonConfig,
  ListMessagesInput,
  Message,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
  UpdateBotInput,
} from '@shared/protocol'
import { DEFAULT_PREFERENCES } from '@shared/preferences'
import type { UpdaterState } from '@shared/updater'
import { vi } from 'vitest'

export const sampleBot = (id: string, name: string, status: Bot['status'] = 'idle'): Bot => ({
  id,
  name,
  color: '#3ecf9a',
  avatar: 'blob-0',
  workspace: `/home/me/odela-workspace/${name}`,
  agent: 'pi',
  terminal_ref: 't7',
  created_at: '2026-12-23T08:00:00.000Z',
  status,
  last_message: null,
  unread_count: 0,
  last_read_message_id: null,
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
  const base: DesktopBridge = {
    desktopInfo: vi.fn(async () => ({ version: '0.1.0', platform: 'linux' })),
    desktopCapabilities: vi.fn(async () => ({
      trayAvailable: true,
      notificationsSupported: true,
      shortcutState: 'registered' as const,
      herdrStatus: { state: 'idle' as const, message: '尚未同步到 herdr-app', managedCount: 0 },
    })),
    openNotificationSettings: vi.fn(async () => undefined),
    connectionStatus: vi.fn(async () => ({ state: 'connected' as const })),
    reconnect: vi.fn(async () => undefined),
    uiReportState: vi.fn(),
    preferencesGet: vi.fn(async () => ({ ...DEFAULT_PREFERENCES })),
    preferencesUpdate: vi.fn(async (patch) => ({ ...DEFAULT_PREFERENCES, ...patch })),
    configGet: vi.fn(async (): Promise<DaemonConfig> => ({
      default_agent: 'pi',
      workspace_root: '/home/me/odela-workspace',
      data_dir: '/home/me/.odela',
    })),
    listBots: vi.fn(async () => [] as Bot[]),
    suggestBot: vi.fn(async (_input: SuggestBotInput): Promise<BotSuggestion> => ({
      name: 'nimbus',
      color: '#9b5cf6',
      avatar: 'blob-1',
      workspace: '/home/me/odela-workspace/nimbus',
    })),
    createBot: vi.fn(async (input: CreateBotInput) => sampleBot('b_new', input.name ?? 'random')),
    updateBot: vi.fn(async (input: UpdateBotInput) => sampleBot(input.id, input.name ?? 'bot')),
    deleteBot: vi.fn(async () => undefined),
    listMessages: vi.fn(async (_input: ListMessagesInput) => [] as Message[]),
    sendToBot: vi.fn(async (input: SendToBotInput): Promise<SendToBotResult> => ({
      message: sampleMessage('m_sent', 'user', { text: input.text ?? '' }),
      delivered: true,
    })),
    answer: vi.fn(async (input: AnswerInput): Promise<AnswerResult> => ({
      question: sampleMessage(input.messageId, 'bot', {
        kind: 'question',
        options: ['A'],
        answered: true,
      }),
      message: sampleMessage('m_answer', 'user', { text: input.text ?? '' }),
      delivered: true,
    })),
    markRead: vi.fn(async (input) => ({
      botId: input.botId,
      last_read_message_id: null,
      unread_count: 0,
    })),
    context: vi.fn(async () => [] as Message[]),
    searchQuery: vi.fn(async () => ({ bots: [] as Bot[], messages: [] })),
    pickAttachments: vi.fn(async () => [] as Attachment[]),
    discardAttachment: vi.fn(async () => undefined),
    openAttachment: vi.fn(async () => undefined),
    revealAttachment: vi.fn(async () => undefined),
    updaterGetState: vi.fn(async (): Promise<UpdaterState> => ({ status: 'disabled', version: '0.1.0' })),
    updaterCheck: vi.fn(async (): Promise<UpdaterState> => ({ status: 'disabled', version: '0.1.0' })),
    updaterDownload: vi.fn(async (): Promise<UpdaterState> => ({ status: 'disabled', version: '0.1.0' })),
    updaterInstall: vi.fn(async () => undefined),
    updaterOpenDownloadPage: vi.fn(async () => undefined),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  const bridge = { ...base, ...overrides } as DesktopBridge
  return { bridge, emit }
}
