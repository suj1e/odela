import type { WorkspaceSlashCommand } from '@shared/protocol'

export type SessionAction = 'info' | 'history' | 'compact' | 'goal' | 'recap'

export const LOCAL_COMMANDS: WorkspaceSlashCommand[] = [
  { name: 'info', description: '打开会话信息', source: 'odela' },
  { name: 'history', description: '打开会话历史', source: 'odela' },
  { name: 'compact', description: '压缩当前上下文', source: 'odela' },
  { name: 'goal', description: '打开 Goal', source: 'odela' },
  { name: 'recap', description: '打开 Recap', source: 'odela' }
]
