import { describe, expect, it } from 'vitest'
import type { SessionSummary } from '@shared/ipc'
import { groupSessions, projectName, sessionLabel } from './sidebar-groups'

function session(id: string, cwd: string, title = ''): SessionSummary {
  return { id, cwd, title, status: 'idle' } as SessionSummary
}

describe('sidebar folder grouping', () => {
  it('groups sessions by cwd and sorts folders by label', () => {
    const groups = groupSessions(
      [
        session('1', '/repo/zeta', 'Zeta task'),
        session('2', '/repo/alpha', 'Alpha task'),
        session('3', '/repo/alpha', 'Second alpha task')
      ],
      'Root'
    )

    expect(groups.map((group) => group.label)).toEqual(['alpha', 'zeta'])
    expect(groups.map((group) => group.sessions.length)).toEqual([2, 1])
  })

  it('uses the root label for empty or root cwd', () => {
    expect(projectName('', 'Root')).toBe('Root')
    expect(projectName('/', 'Root')).toBe('Root')
    expect(projectName('/repo/odela', 'Root')).toBe('odela')
  })

  it('falls back to a stable short id when a session has no title', () => {
    expect(sessionLabel(session('abcdef', '/repo/odela'), 'Root')).toBe('odela · cdef')
    expect(sessionLabel(session('abcdef', '/repo/odela', 'Named task'), 'Root')).toBe('Named task')
  })
})
