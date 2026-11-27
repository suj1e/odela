import type { GitChangeKind } from '@shared/files'

export interface GitBadge {
  letter: string
  tone: string
  label: string
}

const BADGES: Record<GitChangeKind, GitBadge> = {
  modified: { letter: 'M', tone: 'text-amber-400', label: '已修改' },
  added: { letter: 'A', tone: 'text-emerald-400', label: '新增' },
  deleted: { letter: 'D', tone: 'text-rose-400', label: '已删除' },
  renamed: { letter: 'R', tone: 'text-sky-400', label: '重命名' },
  copied: { letter: 'C', tone: 'text-sky-400', label: '复制' },
  'type-changed': { letter: 'T', tone: 'text-purple-400', label: '类型变更' },
  untracked: { letter: 'U', tone: 'text-emerald-400', label: '未跟踪' },
  conflicted: { letter: '!', tone: 'text-purple-400', label: '冲突' }
}

export function gitBadge(kind: GitChangeKind): GitBadge {
  return BADGES[kind]
}
