export type RightTab =
  | 'changes'
  | 'browser'
  | 'files'
  | 'plugin'
  | 'terminal'
  | 'subagents'
  | 'history'
  | 'goal'
  | 'recap'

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
}
