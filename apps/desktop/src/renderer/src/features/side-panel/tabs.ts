import { Bot, FileCode, Folder, Globe2, SquareTerminal, TerminalSquare, type LucideIcon } from 'lucide-react'
import type { RightTab } from './types'


export type TabInstancePolicy = 'single' | 'multi'

/** Browser and Terminal are document-like instances; all other surfaces are singletons. */
export const TAB_INSTANCE_POLICY: Record<RightTab, TabInstancePolicy> = {
  browser: 'multi',
  files: 'single',
  plugin: 'multi',
  terminal: 'multi',
  shell: 'single',
  subagents: 'single'
}

export const RIGHT_TABS: Array<{
  id: RightTab
  labelKey: string
  icon: LucideIcon
  shortcut: string
  hidden?: boolean
}> = [
  { id: 'browser', labelKey: 'panes.tabs.browser', icon: Globe2, shortcut: '⌘⇧B' },
  { id: 'files', labelKey: 'panes.tabs.files', icon: Folder, shortcut: '⌘⇧F' },
  { id: 'plugin', labelKey: 'panes.tabs.plugin', icon: FileCode, shortcut: '', hidden: true },
  { id: 'terminal', labelKey: 'panes.tabs.terminal', icon: TerminalSquare, shortcut: '⌘J' },
  { id: 'shell', labelKey: 'panes.tabs.shell', icon: SquareTerminal, shortcut: '' },
  { id: 'subagents', labelKey: 'panes.tabs.subagents', icon: Bot, shortcut: '⌘⇧A' }
]

export const TAB_TINT: Record<RightTab, string> = {
  browser: 'text-chart-1',
  files: 'text-chart-3',
  plugin: 'text-chart-3',
  terminal: 'text-muted-foreground',
  shell: 'text-chart-1',
  subagents: 'text-chart-4'
}
