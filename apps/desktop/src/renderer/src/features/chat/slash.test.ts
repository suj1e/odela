import { describe, expect, it } from 'vitest'
import type { WorkspaceSlashCommand } from '@shared/protocol'
import { filterSlashCommands, filterSubcommands, parseSlashContext } from './slash'

const commands: WorkspaceSlashCommand[] = [
  {
    name: 'model',
    source: 'builtin',
    aliases: ['m'],
    description: 'Switch model',
    subcommands: [
      { name: 'list', description: 'List models' },
      { name: 'set', description: 'Set model', usage: '<name>' }
    ]
  },
  { name: 'clear', source: 'builtin', description: 'Clear transcript' },
  {
    name: 'auth',
    source: 'extension',
    description: 'Manage auth',
    subcommands: [{ name: 'login', description: 'Log in' }]
  }
]

describe('slash parsing', () => {
  it('stays in command mode until a space is typed', () => {
    expect(parseSlashContext('/', commands)).toEqual({ mode: 'command', query: '' })
    expect(parseSlashContext('/mo', commands)).toEqual({ mode: 'command', query: 'mo' })
  })

  it('enters subcommand mode for commands with subcommands', () => {
    expect(parseSlashContext('/model ', commands)).toEqual({
      mode: 'subcommand',
      query: '',
      command: commands[0]
    })
    expect(parseSlashContext('/model se', commands)).toEqual({
      mode: 'subcommand',
      query: 'se',
      command: commands[0]
    })
  })

  it('resolves aliases and ignores commands without subcommands', () => {
    expect(parseSlashContext('/m li', commands)).toMatchObject({
      mode: 'subcommand',
      query: 'li'
    })
    expect(parseSlashContext('/clear ', commands)).toBeNull()
    expect(parseSlashContext('/missing ', commands)).toBeNull()
    expect(parseSlashContext('/model set ', commands)).toBeNull()
  })

  it('rejects multi-line drafts', () => {
    expect(parseSlashContext('/model\nset', commands)).toBeNull()
    expect(parseSlashContext('model', commands)).toBeNull()
  })
})

describe('slash filtering', () => {
  it('matches names, aliases and descriptions', () => {
    expect(filterSlashCommands(commands, 'm').map((command) => command.name)).toEqual([
      'model',
      'auth'
    ])
    expect(filterSlashCommands(commands, 'clear').map((command) => command.name)).toEqual([
      'clear'
    ])
    expect(filterSlashCommands(commands, 'login').map((command) => command.name)).toEqual([
      'auth'
    ])
  })

  it('filters subcommands by name, usage and description', () => {
    expect(filterSubcommands(commands[0], 'se').map((subcommand) => subcommand.name)).toEqual([
      'set'
    ])
    expect(filterSubcommands(commands[0], '<name>').map((subcommand) => subcommand.name)).toEqual([
      'set'
    ])
  })
})
