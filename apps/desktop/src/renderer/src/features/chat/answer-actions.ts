import type { DisplayMessage } from './session-state'
import type { TimelineGroup } from './timeline'

export function messageTextOf(message: DisplayMessage['message']): string {
  return (message.parts ?? [])
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('\n\n')
    .trim()
}

// Only the last answer body of a turn gets a copy action; earlier bodies are
// intermediate work and must not look like a finished answer.
export function answerCopyTarget(group: TimelineGroup): string | undefined {
  if (group.role !== 'assistant') return undefined
  return [...group.items].reverse().find(({ message }) => messageTextOf(message) !== '')?.message.id
}

export function isGroupRunning(
  group: TimelineGroup,
  groups: TimelineGroup[],
  running: boolean,
  activeTurnId?: string
): boolean {
  if (!running || group.role !== 'assistant') return false
  if (
    group.items.some(
      ({ message }) => message.turnId !== undefined && message.turnId === activeTurnId
    )
  ) {
    return true
  }
  const lastAssistantGroupId = [...groups].reverse().find((item) => item.role === 'assistant')?.id
  return (
    group.id === lastAssistantGroupId &&
    !group.items.some(({ message }) => message.turnId !== undefined)
  )
}
