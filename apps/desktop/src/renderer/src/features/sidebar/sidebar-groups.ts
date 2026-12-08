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

export function sessionLabel(session: SessionSummary, rootLabel: string): string {
  if (session.title) return session.title
  const project = projectName(session.cwd, rootLabel)
  return project === rootLabel
    ? `${rootLabel} · ${session.id.slice(-4)}`
    : `${project} · ${session.id.slice(-4)}`
}
