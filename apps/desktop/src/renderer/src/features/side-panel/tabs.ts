import { Bot, Folder, GitCompare, Globe2, History, MessageSquareQuote, Target, TerminalSquare } from 'lucide-react'
import type { RightTab } from './types'


export type TabInstancePolicy = 'single' | 'multi'

/** Browser and Terminal are document-like instances; all other surfaces are singletons. */
export const TAB_INSTANCE_POLICY: Record<RightTab, TabInstancePolicy> = {
  changes: 'single',
  browser: 'multi',
  files: 'single',
  terminal: 'multi',
  subagents: 'single',
  history: 'single',
  goal: 'single',
  recap: 'single'
}

export const RIGHT_TABS: Array<{
  id: RightTab
  label: string
  icon: typeof GitCompare
  shortcut: string
}> = [
  { id: 'changes', label: 'Changes', icon: GitCompare, shortcut: '⌘⇧D' },
  { id: 'browser', label: 'Browser', icon: Globe2, shortcut: '⌘⇧B' },
  { id: 'files', label: 'Files', icon: Folder, shortcut: '⌘⇧F' },
  { id: 'terminal', label: 'Terminal', icon: TerminalSquare, shortcut: '⌘J' },
  { id: 'subagents', label: 'Subagents', icon: Bot, shortcut: '⌘⇧A' },
  { id: 'history', label: 'History', icon: History, shortcut: '⌘⇧H' },
  { id: 'goal', label: 'Goal', icon: Target, shortcut: '⌘⇧G' },
  { id: 'recap', label: 'Recap', icon: MessageSquareQuote, shortcut: '⌘⇧R' }
]

export const INITIAL_TITLES: Record<RightTab, string> = {
  changes: 'Changes',
  browser: 'Browser',
  files: 'Files',
  terminal: 'Terminal',
  subagents: 'Subagents',
  history: 'History',
  goal: 'Goal',
  recap: 'Recap'
}

export const TAB_TINT: Record<RightTab, string> = {
  changes: 'text-chart-2',
  browser: 'text-chart-1',
  files: 'text-chart-3',
  terminal: 'text-muted-foreground',
  subagents: 'text-chart-4',
  history: 'text-muted-foreground',
  goal: 'text-chart-2',
  recap: 'text-chart-1'
}
