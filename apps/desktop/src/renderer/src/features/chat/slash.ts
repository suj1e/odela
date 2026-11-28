import type { WorkspaceSlashCommand } from '@shared/protocol'

export type SlashContext =
  | { mode: 'command'; query: string }
  | { mode: 'subcommand'; query: string; command: WorkspaceSlashCommand }

export function parseSlashContext(
  draft: string,
  commands: WorkspaceSlashCommand[]
): SlashContext | null {
  if (!draft.startsWith('/') || draft.includes('\n')) return null
  const body = draft.slice(1)
  const separator = body.search(/\s/)
  if (separator < 0) return { mode: 'command', query: body.toLowerCase() }

  const name = body.slice(0, separator).toLowerCase()
  const rest = body.slice(separator + 1)
  // Once an argument starts after the subcommand token, the palette steps aside.
  if (/\s/.test(rest.trimStart())) return null
  const query = rest.trim().toLowerCase()
  const command = commands.find(
    (candidate) =>
      candidate.name.toLowerCase() === name ||
      (candidate.aliases ?? []).some((alias) => alias.toLowerCase() === name)
  )
  if (!command?.subcommands?.length) return null
  return { mode: 'subcommand', query, command }
}

export function filterSlashCommands(
  commands: WorkspaceSlashCommand[],
  query: string
): WorkspaceSlashCommand[] {
  const term = query.trim().toLowerCase()
  if (!term) return commands
  return commands.filter((command) =>
    [
      command.name,
      ...(command.aliases ?? []),
      command.description ?? '',
      command.inputHint ?? '',
      ...(command.subcommands ?? []).flatMap((subcommand) => [
        subcommand.name,
        subcommand.description ?? '',
        subcommand.usage ?? ''
      ])
    ]
      .filter(Boolean)
      .some((value) => value.toLowerCase().includes(term))
  )
}

export function filterSubcommands(
  command: WorkspaceSlashCommand,
  query: string
): NonNullable<WorkspaceSlashCommand['subcommands']> {
  const term = query.trim().toLowerCase()
  const subcommands = command.subcommands ?? []
  if (!term) return subcommands
  return subcommands.filter((subcommand) =>
    [subcommand.name, subcommand.description ?? '', subcommand.usage ?? '']
      .filter(Boolean)
      .some((value) => value.toLowerCase().includes(term))
  )
}
