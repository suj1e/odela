export type RightTab =
  | 'changes'
  | 'browser'
  | 'files'
  | 'file'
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
  instance?: number
  agentControlled?: boolean
}
