import { describe, expect, it } from 'vitest'
import type { WorkspaceSlashCommand } from '@shared/protocol'
import { buildSlashCommands } from './command-registry'

const commands: WorkspaceSlashCommand[] = [
  { name: 'model', source: 'builtin', description: 'Switch model' },
  { name: 'compact', source: 'builtin', description: 'Compact context' },
  { name: 'skill:aso', source: 'skill', description: 'App Store optimization' },
  { name: 'skill:review', source: 'skill', description: 'Review code' },
  { name: 'notion:make-page', source: 'extension' }
]

describe('buildSlashCommands', () => {
  it('keeps harness commands and groups them by source', () => {
    const built = buildSlashCommands(commands)
    expect(built.find((command) => command.name === 'model')?.group).toBe('builtin')
    expect(built.find((command) => command.name === 'notion:make-page')?.group).toBe('plugins')
  })

  it('aggregates skill commands under /skill', () => {
    const built = buildSlashCommands(commands)
    const skill = built.find((command) => command.name === 'skill')
    expect(skill?.group).toBe('skills')
    expect(skill?.subcommands?.map((subcommand) => subcommand.name)).toEqual(['aso', 'review'])
    expect(built.some((command) => command.name.startsWith('skill:'))).toBe(false)
  })
})
