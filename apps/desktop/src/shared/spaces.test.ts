import { describe, expect, it } from 'vitest'
import type { SpaceSessionRef } from './spaces'
import { filterSessions, normalizeSpaceFolder } from './spaces'

function session(id: string, cwd: string, harnessId: 'omp' | 'pi'): SpaceSessionRef {
  return { id, cwd, harnessId }
}

const sessions = [
  session('a', '/repo/app', 'omp'),
  session('b', '/repo/app/', 'omp'),
  session('c', '/repo/app', 'pi'),
  session('d', '/repo/app/sub', 'omp'),
  session('e', 'C:\\Repo\\App', 'omp'),
  session('f', '/repo/other', 'pi')
]

describe('normalizeSpaceFolder', () => {
  it('normalizes separators and trailing slashes', () => {
    expect(normalizeSpaceFolder('/repo/app/')).toBe('/repo/app')
    expect(normalizeSpaceFolder('/repo//app///')).toBe('/repo/app')
    expect(normalizeSpaceFolder('C:\\Repo\\App\\')).toBe('c:/repo/app')
    expect(normalizeSpaceFolder('/')).toBe('/')
    expect(normalizeSpaceFolder('')).toBe('')
  })

  it('case-folds only Windows and UNC paths', () => {
    expect(normalizeSpaceFolder('C:/Repo/App')).toBe('c:/repo/app')
    expect(normalizeSpaceFolder('//Server/Share')).toBe('//server/share')
    expect(normalizeSpaceFolder('/Repo/App')).toBe('/Repo/App')
  })
})

describe('filterSessions', () => {
  it('matches exact folder and harness, ignoring separator style', () => {
    expect(filterSessions({ folder: '/repo/app', harness: 'omp' }, sessions).map((s) => s.id))
      .toEqual(['a', 'b'])
    expect(
      filterSessions({ folder: '/repo/app/', harness: 'pi' }, sessions).map((s) => s.id)
    ).toEqual(['c'])
  })

  it('does not bind nested folders or other harnesses', () => {
    expect(
      filterSessions({ folder: '/repo/app', harness: 'omp' }, sessions).some((s) => s.id === 'd')
    ).toBe(false)
    expect(
      filterSessions({ folder: '/repo/app', harness: 'omp' }, sessions).some((s) => s.id === 'f')
    ).toBe(false)
  })

  it('matches Windows paths case-insensitively', () => {
    expect(filterSessions({ folder: 'c:/repo/app', harness: 'omp' }, sessions).map((s) => s.id))
      .toEqual(['e'])
  })

  it('returns nothing for an empty space folder or empty cwd', () => {
    expect(filterSessions({ folder: '', harness: 'omp' }, sessions)).toEqual([])
    expect(filterSessions({ folder: '/repo/app', harness: 'omp' }, [session('x', '', 'omp')]))
      .toEqual([])
  })

  it('preserves session order', () => {
    const reversed = [...sessions].reverse()
    expect(filterSessions({ folder: '/repo/app', harness: 'omp' }, reversed).map((s) => s.id))
      .toEqual(['b', 'a'])
  })
})
