import type { WorkspaceSlashCommand } from '@shared/protocol'

export type SessionAction = 'info' | 'history' | 'compact' | 'goal' | 'recap'

export const LOCAL_COMMANDS: WorkspaceSlashCommand[] = [
  { name: 'info', description: 'chat.composer.localCommands.info', source: 'odela' },
  { name: 'history', description: 'chat.composer.localCommands.history', source: 'odela' },
  { name: 'compact', description: 'chat.composer.localCommands.compact', source: 'odela' },
  { name: 'goal', description: 'chat.composer.localCommands.goal', source: 'odela' },
  { name: 'recap', description: 'chat.composer.localCommands.recap', source: 'odela' }
]
