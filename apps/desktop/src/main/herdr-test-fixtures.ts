import { vi } from 'vitest'
import type { Preferences } from '@shared/preferences'
import type { Bot } from '@shared/protocol'
import { DEFAULT_PREFERENCES } from '@shared/preferences'
import type { HerdrCommandResult } from './herdr-cli'

export const sampleBot = (id: string, terminalRef: string): Bot => ({
  id,
  name: id,
  color: '#3ecf9a',
  avatar: 'blob-0',
  workspace: `/home/me/odela-workspace/${id}`,
  agent: 'pi',
  terminal_ref: terminalRef,
  created_at: '2026-12-23T08:00:00.000Z',
  status: 'idle',
  last_message: null,
  unread_count: 0,
  last_read_message_id: null,
})

export function layoutJson(panes: Iterable<string>): string {
  return JSON.stringify({
    spaces: [
      {
        id: 'sp1',
        name: 'user-space',
        tabs: [
          {
            id: 'tb1',
            terminals: [...panes].map((terminal) => ({
              terminal,
              pane: `pane-${terminal}`,
              status: 'idle',
              sub_agents: [],
            })),
          },
          {
            id: 'tb2',
            terminals: [
              { terminal: 't-hidden-child', pane: null, sub_agents: [] },
              { terminal: 't-parent', pane: 'pane-t-parent', sub_agents: [] },
            ],
          },
        ],
      },
    ],
  })
}

export function fakeRunner(initial: string[] = [], overrides?: {
  ls?: () => HerdrCommandResult
  keep?: (ref: string) => HerdrCommandResult | undefined
  park?: (ref: string) => HerdrCommandResult | undefined
}) {
  const panes = new Set(initial)
  const calls: string[][] = []
  const keepCalls: string[] = []
  const parkCalls: string[] = []
  const run = vi.fn(async (args: readonly string[]): Promise<HerdrCommandResult> => {
    calls.push([...args])
    if (args[0] === 'ls') {
      return overrides?.ls?.() ?? { ok: true, stdout: layoutJson(panes) }
    }
    if (args[1] === 'terminal.keep') {
      const ref = args[3] ?? ''
      keepCalls.push(ref)
      const forced = overrides?.keep?.(ref)
      if (forced) return forced
      panes.add(ref)
      return { ok: true, stdout: '{}' }
    }
    if (args[1] === 'terminal.park') {
      const ref = args[3] ?? ''
      parkCalls.push(ref)
      const forced = overrides?.park?.(ref)
      if (forced) return forced
      panes.delete(ref)
      return { ok: true, stdout: '{}' }
    }
    return { ok: false, stdout: '', errorCode: 'UNEXPECTED' }
  })
  return { run, calls, keepCalls, parkCalls, panes }
}

export function prefs(showBotInHerdrApp = true): Preferences {
  return { ...DEFAULT_PREFERENCES, showBotInHerdrApp }
}

