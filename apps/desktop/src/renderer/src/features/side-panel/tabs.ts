import { Bot, FileCode, Folder, GitCompare, Globe2, History, MessageSquareQuote, Target, TerminalSquare } from 'lucide-react'
import type { RightTab } from './types'


export type TabInstancePolicy = 'single' | 'multi'

/** Browser and Terminal are document-like instances; all other surfaces are singletons. */
export const TAB_INSTANCE_POLICY: Record<RightTab, TabInstancePolicy> = {
  changes: 'single',
  browser: 'multi',
  files: 'single',
  plugin: 'multi',
  terminal: 'multi',
  subagents: 'single',
  history: 'single',
  goal: 'single',
  recap: 'single'
}

export const RIGHT_TABS: Array<{
  id: RightTab
  labelKey: string
  icon: typeof GitCompare
  shortcut: string
  hidden?: boolean
}> = [
  { id: 'changes', labelKey: 'panes.tabs.changes', icon: GitCompare, shortcut: '⌘⇧D' },
  { id: 'browser', labelKey: 'panes.tabs.browser', icon: Globe2, shortcut: '⌘⇧B' },
  { id: 'files', labelKey: 'panes.tabs.files', icon: Folder, shortcut: '⌘⇧F' },
  { id: 'plugin', labelKey: 'panes.tabs.plugin', icon: FileCode, shortcut: '', hidden: true },
  { id: 'terminal', labelKey: 'panes.tabs.terminal', icon: TerminalSquare, shortcut: '⌘J' },
  { id: 'subagents', labelKey: 'panes.tabs.subagents', icon: Bot, shortcut: '⌘⇧A' },
  { id: 'history', labelKey: 'panes.tabs.history', icon: History, shortcut: '⌘⇧H' },
  { id: 'goal', labelKey: 'panes.tabs.goal', icon: Target, shortcut: '⌘⇧G' },
  { id: 'recap', labelKey: 'panes.tabs.recap', icon: MessageSquareQuote, shortcut: '⌘⇧R' }
]

export const TAB_TINT: Record<RightTab, string> = {
  changes: 'text-chart-2',
  browser: 'text-chart-1',
  files: 'text-chart-3',
  plugin: 'text-chart-3',
  terminal: 'text-muted-foreground',
  subagents: 'text-chart-4',
  history: 'text-muted-foreground',
  goal: 'text-chart-2',
  recap: 'text-chart-1'
}
