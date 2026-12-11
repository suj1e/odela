export type RightTab =
  | 'browser'
  | 'files'
  | 'plugin'
  | 'terminal'
  | 'shell'
  | 'subagents'

export interface SidePanelTab {
  key: string
  kind: RightTab | 'new'
  title?: string
  path?: string
  pluginId?: string
  contributionId?: string
  input?: import('@/plugins/api').TabInput
  instance?: number
  agentControlled?: boolean
  pinned?: boolean
}
