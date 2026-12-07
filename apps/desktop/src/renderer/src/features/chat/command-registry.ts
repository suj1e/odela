import type { WorkspaceSlashCommand } from '@shared/protocol'

export type SlashCommandGroup = 'omp' | 'skills' | 'plugins' | 'odela'

export interface SlashCommandEntry extends WorkspaceSlashCommand {
  group: SlashCommandGroup
}

const GROUP_ORDER: SlashCommandGroup[] = ['omp', 'skills', 'plugins', 'odela']
const SKILL_PREFIX = 'skill:'

function isSkill(command: WorkspaceSlashCommand): boolean {
  return command.source === 'skill' || command.name.startsWith(SKILL_PREFIX)
}

function groupForSource(source: string): SlashCommandGroup {
  if (source === 'odela') return 'odela'
  if (source === 'builtin' || source === 'omp') return 'omp'
  return 'plugins'
}

export function buildSlashCommands(
  ompCommands: WorkspaceSlashCommand[],
  localCommands: WorkspaceSlashCommand[]
): SlashCommandEntry[] {
  const ompNames = new Set(ompCommands.map((command) => command.name))
  const skills = ompCommands.filter(isSkill)
  const entries: SlashCommandEntry[] = ompCommands
    .filter((command) => !isSkill(command))
    .map((command) => ({ ...command, group: groupForSource(command.source) }))

  if (skills.length > 0 && !ompNames.has('skill')) {
    entries.push({
      name: 'skill',
      source: 'skill',
      group: 'skills',
      subcommands: skills
        .map((command) => ({
          name: command.name.startsWith(SKILL_PREFIX)
            ? command.name.slice(SKILL_PREFIX.length)
            : command.name,
          description: command.description,
          usage: command.inputHint
        }))
        .sort((left, right) => left.name.localeCompare(right.name))
    })
  }

  for (const command of localCommands) {
    if (ompNames.has(command.name)) continue
    entries.push({ ...command, group: groupForSource(command.source) })
  }

  return entries.sort(
    (left, right) => GROUP_ORDER.indexOf(left.group) - GROUP_ORDER.indexOf(right.group)
  )
}
