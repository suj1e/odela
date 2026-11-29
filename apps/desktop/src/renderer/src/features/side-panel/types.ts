export type RightTab = 'changes' | 'browser' | 'files' | 'terminal' | 'subagents' | 'history' | 'goal' | 'recap'

export interface SidePanelTab {
  key: string
  kind: RightTab | 'new'
  title?: string
  agentControlled?: boolean
}
