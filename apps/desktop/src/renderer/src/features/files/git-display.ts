import type { GitChangeKind } from '@shared/files'

export interface GitBadge {
  letter: string
  tone: string
  label: string
}

const BADGES: Record<GitChangeKind, GitBadge> = {
  modified: { letter: 'M', tone: 'text-chart-3', label: '已修改' },
  added: { letter: 'A', tone: 'text-chart-2', label: '新增' },
  deleted: { letter: 'D', tone: 'text-destructive', label: '已删除' },
  renamed: { letter: 'R', tone: 'text-chart-1', label: '重命名' },
  copied: { letter: 'C', tone: 'text-chart-1', label: '复制' },
  'type-changed': { letter: 'T', tone: 'text-chart-4', label: '类型变更' },
  untracked: { letter: 'U', tone: 'text-chart-2', label: '未跟踪' },
  conflicted: { letter: '!', tone: 'text-destructive', label: '冲突' }
}

export function gitBadge(kind: GitChangeKind): GitBadge {
  return BADGES[kind]
}
