import { vi } from 'vitest'
import type { Bot } from '@shared/protocol'
import type { Preferences } from '@shared/preferences'
import { HerdrIntegration, type HerdrIntegrationDeps } from './herdr-integration'
import { WORKSPACE_ROOT, HerdrSimulator, prefs, sampleBot } from './herdr-test-fixtures'

export function integrationDeps(
  sim: HerdrSimulator,
  options: {
    getPreferences?: () => Preferences
    getBots?: () => Promise<Bot[]>
    getWorkspaceRoot?: () => Promise<string>
    now?: () => string
    onStatus?: (status: unknown) => void
  } = {},
) {
  return {
    getPreferences: options.getPreferences ?? (() => prefs(true)),
    getBots: options.getBots ?? (async () => [sampleBot('odela', 't7')]),
    getWorkspaceRoot: options.getWorkspaceRoot ?? (async () => WORKSPACE_ROOT),
    run: sim.run,
    ...(options.now ? { now: options.now } : {}),
    ...(options.onStatus ? { onStatus: options.onStatus } : {}),
  }
}

export function makeTestIntegration(
  sim: HerdrSimulator,
  options: Parameters<typeof integrationDeps>[1] = {},
) {
  const statuses: unknown[] = []
  const integration = new HerdrIntegration(
    integrationDeps(sim, {
      ...options,
      onStatus: (status) => statuses.push(status),
    }),
  )
  return { integration, statuses }
}

export function addDefaultUserSpace(sim: HerdrSimulator) {
  return sim.addUserSpace({
    id: 'sp_user',
    name: 'buddy-bot',
    folder: 'D:/dev/rmz',
    active: true,
    tabs: [
      {
        id: 'tb_user',
        name: '1',
        active: true,
        terminals: [{ terminal: 't_user', pane: 'pane_t_user' }],
      },
      {
        id: 'tb_user_2',
        name: '2',
        active: false,
        terminals: [{ terminal: 't_other', pane: 'pane_t_other' }],
      },
    ],
  })
}
