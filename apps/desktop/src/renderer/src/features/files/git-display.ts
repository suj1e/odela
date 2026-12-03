import type { GitChangeKind } from '@shared/files'

export interface GitBadge {
  letter: string
  tone: string
  labelKey: string
}

const BADGES: Record<GitChangeKind, GitBadge> = {
  modified: { letter: 'M', tone: 'text-chart-3', labelKey: 'panes.git.modified' },
  added: { letter: 'A', tone: 'text-chart-2', labelKey: 'panes.git.added' },
  deleted: { letter: 'D', tone: 'text-destructive', labelKey: 'panes.git.deleted' },
  renamed: { letter: 'R', tone: 'text-chart-1', labelKey: 'panes.git.renamed' },
  copied: { letter: 'C', tone: 'text-chart-1', labelKey: 'panes.git.copied' },
  'type-changed': { letter: 'T', tone: 'text-chart-4', labelKey: 'panes.git.typeChanged' },
  untracked: { letter: 'U', tone: 'text-chart-2', labelKey: 'panes.git.untracked' },
  conflicted: { letter: '!', tone: 'text-destructive', labelKey: 'panes.git.conflicted' }
}

export function gitBadge(kind: GitChangeKind): GitBadge {
  return BADGES[kind]
}
