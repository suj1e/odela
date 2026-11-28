import { Bot, Folder, GitCompare, Globe2, TerminalSquare } from 'lucide-react'
import type { RightTab } from './types'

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
  { id: 'subagents', label: 'Subagents', icon: Bot, shortcut: '⌘⇧A' }
]

export const INITIAL_TITLES: Record<RightTab, string> = {
  changes: 'Changes',
  browser: 'Browser',
  files: 'Files',
  terminal: 'Terminal',
  subagents: 'Subagents'
}

export const TAB_TINT: Record<RightTab, string> = {
  changes: 'text-emerald-600',
  browser: 'text-sky-600',
  files: 'text-amber-600',
  terminal: 'text-stone-600',
  subagents: 'text-violet-500'
}
