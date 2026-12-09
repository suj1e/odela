import type { SessionSummary } from '@shared/ipc'

export type ProjectGroup = {
  key: string
  label: string
  sessions: SessionSummary[]
}

export function groupSessions(sessions: SessionSummary[], rootLabel: string): ProjectGroup[] {
  const groups = new Map<string, ProjectGroup>()
  for (const session of sessions) {
    const key = session.cwd
    const label = projectName(session.cwd, rootLabel)
    const group = groups.get(key) ?? { key, label, sessions: [] }
    group.sessions.push(session)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label))
}

export function projectName(cwd: string, rootLabel: string): string {
  const parts = cwd.split(/[\\/]+/).filter(Boolean)
  return parts.length === 0 ? rootLabel : parts.at(-1)!
}

/**
 * Applies the saved project preferences: pinned first in pin order, then the
 * saved order, then any project that has not been placed yet.
 */
export function orderProjects(
  groups: ProjectGroup[],
  order: string[],
  pinned: string[]
): ProjectGroup[] {
  const byKey = new Map(groups.map((group) => [group.key, group]))
  const placed = new Set<string>()
  const result: ProjectGroup[] = []

  const take = (key: string): void => {
    const group = byKey.get(key)
    if (!group || placed.has(key)) return
    placed.add(key)
    result.push(group)
  }

  for (const key of pinned) take(key)
  for (const key of order) take(key)
  for (const group of groups) take(group.key)
  return result
}

/**
 * Reorders the unpinned subsequence while keeping pinned projects at their
 * base positions, so unpinning restores the project where it was.
 */
export function reorderUnpinned(
  order: string[],
  pinned: string[],
  oldIndex: number,
  newIndex: number,
  allKeys: string[]
): string[] {
  const pinnedSet = new Set(pinned)
  const base = [...order, ...allKeys.filter((key) => !order.includes(key))]
  const unpinned = base.filter((key) => !pinnedSet.has(key))
  if (oldIndex < 0 || oldIndex >= unpinned.length) return base

  const [moved] = unpinned.splice(oldIndex, 1)
  unpinned.splice(Math.max(0, Math.min(newIndex, unpinned.length)), 0, moved)

  let index = 0
  return base.map((key) => (pinnedSet.has(key) ? key : unpinned[index++]))
}

export function sessionLabel(session: SessionSummary, rootLabel: string): string {
  if (session.title) return session.title
  const project = projectName(session.cwd, rootLabel)
  return project === rootLabel
    ? `${rootLabel} · ${session.id.slice(-4)}`
    : `${project} · ${session.id.slice(-4)}`
}
