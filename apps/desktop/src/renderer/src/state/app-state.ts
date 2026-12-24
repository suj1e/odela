import type { DaemonConnectionState, DesktopCapabilities } from '@shared/bridge'
import type { Bot, DaemonConfig, Message, SearchResult } from '@shared/protocol'
import type { HerdrIntegrationStatus } from '@shared/herdr'
import type { Preferences } from '@shared/preferences'
import type { UpdaterState } from '@shared/updater'

export interface SearchState {
  query: string
  loading: boolean
  error: string | null
  result: SearchResult | null
  jumpLoading: boolean
  jumpError: string | null
  pendingJump: { botId: string; messageId: string } | null
}

export interface AppState {
  connection: DaemonConnectionState
  loaded: boolean
  loading: boolean
  loadError: string | null
  bots: Bot[]
  selectedBotId: string | null
  messages: Record<string, Message[]>
  messagesLoading: Record<string, boolean>
  messageLoadErrors: Record<string, string | null>
  config: DaemonConfig | null
  configLoading: boolean
  configError: string | null
  preferences: Preferences | null
  preferencesLoading: boolean
  preferencesError: string | null
  capabilities: DesktopCapabilities | null
  herdrStatus: HerdrIntegrationStatus | null
  updater: UpdaterState | null
  search: SearchState
  highlight: { botId: string; messageId: string } | null
  openSettingsTick: number
}

export interface AppState {
  connection: DaemonConnectionState
  loaded: boolean
  loading: boolean
  loadError: string | null
  bots: Bot[]
  selectedBotId: string | null
  messages: Record<string, Message[]>
  messagesLoading: Record<string, boolean>
  messageLoadErrors: Record<string, string | null>
  config: DaemonConfig | null
  configLoading: boolean
  configError: string | null
  preferences: Preferences | null
  preferencesLoading: boolean
  preferencesError: string | null
  capabilities: DesktopCapabilities | null
  updater: UpdaterState | null
  search: SearchState
  highlight: { botId: string; messageId: string } | null
  openSettingsTick: number
}

export const initialAppState: AppState = {
  connection: { state: 'connecting' },
  loaded: false,
  loading: true,
  loadError: null,
  bots: [],
  selectedBotId: null,
  messages: {},
  messagesLoading: {},
  messageLoadErrors: {},
  config: null,
  configLoading: false,
  configError: null,
  preferences: null,
  preferencesLoading: false,
  preferencesError: null,
  capabilities: null,
  herdrStatus: null,
  updater: null,
  search: {
    query: '',
    loading: false,
    error: null,
    result: null,
    jumpLoading: false,
    jumpError: null,
    pendingJump: null,
  },
  highlight: null,
  openSettingsTick: 0,
}

