import type { WorkspaceSessionEntry } from '@shared/protocol'
import type { DisplayMessage } from './session-state'

export interface TimelineGroup {
  id: string
  role: string
  items: DisplayMessage[]
}

export type TimelineItem =
  | { kind: 'group'; group: TimelineGroup }
  | { kind: 'compaction'; entry: WorkspaceSessionEntry; time: number }

export function buildTimeline(
  groups: TimelineGroup[],
  compactions: WorkspaceSessionEntry[]
): TimelineItem[] {
  const markers = compactions
    .map((entry) => ({ entry, time: entry.timestamp ? new Date(entry.timestamp).getTime() : 0 }))
    .sort((a, b) => a.time - b.time)
  const timeline: TimelineItem[] = []
  let markerIndex = 0

  for (const group of groups) {
    const firstTime = new Date(group.items[0]?.message.createdAt ?? 0).getTime()
    while (markerIndex < markers.length && markers[markerIndex]!.time <= firstTime) {
      const marker = markers[markerIndex++]!
      timeline.push({ kind: 'compaction', entry: marker.entry, time: marker.time })
    }
    timeline.push({ kind: 'group', group })
  }
  while (markerIndex < markers.length) {
    const marker = markers[markerIndex++]!
    timeline.push({ kind: 'compaction', entry: marker.entry, time: marker.time })
  }
  return timeline
}

/** Groups consecutive messages by role before building the timeline. */
export function groupMessages(messages: DisplayMessage[]): TimelineGroup[] {
  const groups: TimelineGroup[] = []
  for (const item of messages) {
    const last = groups[groups.length - 1]
    if (last && last.role === item.message.role) last.items.push(item)
    else groups.push({ id: item.message.id, role: item.message.role, items: [item] })
  }
  return groups
}

export function buildTimelineForMessages(
  messages: DisplayMessage[],
  compactions: WorkspaceSessionEntry[]
): { groups: TimelineGroup[]; timeline: TimelineItem[] } {
  const groups = groupMessages(messages)
  return { groups, timeline: buildTimeline(groups, compactions) }
}
