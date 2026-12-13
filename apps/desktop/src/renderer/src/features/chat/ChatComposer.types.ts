import type { PromptImage, WorkspaceSlashCommand } from '@shared/protocol'
import type { ContextBreakdown } from './ContextMeter'
import type { TokenUsage } from './context/context-usage'

export interface ChatComposerProps {
  sessionId: string
  running: boolean
  loading: boolean
  blocked?: boolean
  commands: WorkspaceSlashCommand[]
  history: string[]
  contextUsage?: { tokens: number; contextWindow: number; percent: number }
  breakdown?: ContextBreakdown
  usageTotals?: TokenUsage
  model?: string
  thinking?: string
  canSteer?: boolean
  canFollowUp?: boolean
  canPredict?: boolean
  canShell?: boolean
  queueShelf?: React.ReactNode
  onSend: (
    text: string,
    images: PromptImage[],
    streamingBehavior?: 'steer' | 'followUp'
  ) => Promise<void>
  onStop: () => Promise<void>
  onShell?: (command: string, exclude: boolean) => Promise<void>
  onCompact?: (instructions?: string) => Promise<void>
}

export interface ChatComposerHandle {
  addFiles: (files: FileList | File[]) => Promise<void>
  focus: () => void
  setDraft: (text: string) => void
  getDraft: () => string
  replaceDraft: (text: string) => void
}
