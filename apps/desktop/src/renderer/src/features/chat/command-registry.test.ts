import { describe, expect, it } from 'vitest'
import type { WorkspaceSlashCommand } from '@shared/protocol'
import { buildSlashCommands } from './command-registry'

const omp: WorkspaceSlashCommand[] = [
  { name: 'model', source: 'builtin', description: 'Switch model' },
  { name: 'compact', source: 'builtin', description: 'Compact context' },
  { name: 'skill:aso', source: 'skill', description: 'App Store optimization' },
  { name: 'skill:review', source: 'skill', description: 'Review code' },
  { name: 'notion:make-page', source: 'extension' }
]

const local: WorkspaceSlashCommand[] = [
  { name: 'compact', source: 'odela', description: 'Local compact' },
  { name: 'goal', source: 'odela', description: 'Open Goal' }
]

describe('buildSlashCommands', () => {
  it('lets OMP commands win over local commands', () => {
    const compact = buildSlashCommands(omp, local).filter((command) => command.name === 'compact')
    expect(compact).toHaveLength(1)
    expect(compact[0].source).toBe('builtin')
  })

  it('aggregates skill commands under /skill', () => {
    const skill = buildSlashCommands(omp, local).find((command) => command.name === 'skill')
    expect(skill?.group).toBe('skills')
    expect(skill?.subcommands?.map((subcommand) => subcommand.name)).toEqual(['aso', 'review'])
    expect(buildSlashCommands(omp, local).some((command) => command.name.startsWith('skill:'))).toBe(false)
  })

  it('keeps local actions that OMP does not provide', () => {
    const commands = buildSlashCommands(omp, local)
    expect(commands.find((command) => command.name === 'goal')?.group).toBe('odela')
  })
})
