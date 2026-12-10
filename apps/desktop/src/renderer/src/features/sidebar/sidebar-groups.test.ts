import { describe, expect, it } from 'vitest'
import type { SessionSummary } from '@shared/ipc'
import {
  groupSessions,
  orderProjects,
  projectName,
  reorderUnpinned,
  sessionLabel
} from './sidebar-groups'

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

  it('uses a friendly placeholder until a session has a title', () => {
    expect(sessionLabel(session('abcdef', '/repo/odela'), 'New session')).toBe('New session')
    expect(sessionLabel(session('abcdef', '/repo/odela', 'Named task'), 'New session')).toBe('Named task')
  })
})

describe('sidebar project order', () => {
  const groups = groupSessions(
    [
      session('1', '/repo/zeta'),
      session('2', '/repo/alpha'),
      session('3', '/repo/mid'),
      session('4', '/repo/new')
    ],
    'Root'
  )

  it('renders pinned projects first, then saved order, then unknown projects', () => {
    const ordered = orderProjects(
      groups,
      ['/repo/mid', '/repo/zeta'],
      ['/repo/new']
    )
    expect(ordered.map((group) => group.label)).toEqual(['new', 'mid', 'zeta', 'alpha'])
  })

  it('keeps pinned projects at their base positions when reordering unpinned ones', () => {
    const order = ['/repo/mid', '/repo/new', '/repo/zeta', '/repo/alpha']
    const next = reorderUnpinned(order, ['/repo/new'], 2, 0, order)
    expect(next).toEqual(['/repo/alpha', '/repo/new', '/repo/mid', '/repo/zeta'])
  })
})
