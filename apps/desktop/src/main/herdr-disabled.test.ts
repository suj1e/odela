import { describe, expect, it, vi } from 'vitest'
import {
  BOTS_SPACE_NAME,
  HerdrSimulator,
  WORKSPACE_ROOT,
  prefs,
  sampleBot,
} from './herdr-test-fixtures'
import { addDefaultUserSpace, makeTestIntegration } from './herdr-integration-fixtures'

function dedicatedSpaceWithBotTab(sim: HerdrSimulator) {
  return sim.addUserSpace({
    id: 'sp_odela',
    name: BOTS_SPACE_NAME,
    folder: WORKSPACE_ROOT,
    active: false,
    tabs: [
      {
        id: 'tb_bots_old',
        name: 'odela',
        active: true,
        terminals: [
          { terminal: 't_old', pane: 'pane_old', name: 'odela' },
          { terminal: 't8', pane: 'pane_8', name: null },
          { terminal: 't_manual', pane: 'pane_m', name: 'my-shell' },
          { terminal: 't_anon', pane: 'pane_a', name: null },
        ],
      },
      {
        id: 'tb_bots_other',
        name: '2',
        active: false,
        terminals: [{ terminal: 't_keep_user', pane: 'pane_ku', name: null }],
      },
    ],
  })
}

describe('HerdrIntegration disabled startup cleanup', () => {
  it('cleans dedicated-space Bot terminals after a disabled restart, spares other terminals, and keeps again when re-enabled', async () => {
    const sim = new HerdrSimulator()
    const user = addDefaultUserSpace(sim)
    user.tabs[0].terminals.push({ terminal: 't_foreign', pane: 'pane_foreign', name: 'odela' })
    dedicatedSpaceWithBotTab(sim)
    let enabled = false
    const bots = [sampleBot('odela', 't9n'), sampleBot('nimbus', 't8')]
    const { integration } = makeTestIntegration(sim, {
      getPreferences: () => prefs(enabled),
      getBots: async () => bots,
    })

    const off = await integration.sync()
    expect(off).toMatchObject({ state: 'disabled', managedCount: 0 })
    expect(off.message).toContain('已关闭')
    expect(sim.calls).toEqual([
      ['ls'],
      ['do', 'terminal.park', '--terminal', 't_old'],
      ['do', 'terminal.park', '--terminal', 't8'],
    ])
    const target = sim.spaceByName(BOTS_SPACE_NAME)!
    expect(target.tabs.flatMap((tab) => tab.terminals.map((item) => item.terminal))).toEqual([
      't_manual',
      't_anon',
      't_keep_user',
    ])
    expect(user.tabs[0].terminals.map((item) => item.terminal)).toEqual(['t_user', 't_foreign'])
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.activeTabId()).toBe('tb_user')
    expect(sim.commandCalls('space.select')).toEqual([])
    expect(sim.commandCalls('space.new')).toEqual([])

    enabled = true
    const on = await integration.sync()
    expect(on).toMatchObject({ state: 'synced', managedCount: 2 })
    expect(on.message).toBe('已在 odela bots 中显示 2 个 Bot 终端')
    expect(sim.commandCalls('terminal.keep')).toEqual([
      ['do', 'terminal.keep', '--terminal', 't9n', '--place', 'tab'],
      ['do', 'terminal.keep', '--terminal', 't8', '--place', 'tab'],
    ])
    expect(target.tabs.flatMap((tab) => tab.terminals.map((item) => item.terminal))).toEqual([
      't_manual',
      't_anon',
      't_keep_user',
      't9n',
      't8',
    ])
    expect(user.tabs[0].terminals.map((item) => item.terminal)).toEqual(['t_user', 't_foreign'])
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.activeTabId()).toBe('tb_user')
  })

  it('retries failed parks on disabled sync and degrades quietly when herdr-app is unavailable', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    dedicatedSpaceWithBotTab(sim)
    let failPark = true
    sim.failWhen = (args) => failPark && args[1] === 'terminal.park'
    const { integration } = makeTestIntegration(sim, {
      getPreferences: () => prefs(false),
      getBots: async () => [sampleBot('odela', 't9n'), sampleBot('nimbus', 't8')],
    })
    const failed = await integration.sync()
    expect(failed.state).toBe('error')
    expect(failed.message).toContain('未能收回显示')
    expect(sim.commandCalls('terminal.park').length).toBe(2)

    failPark = false
    const retried = await integration.sync()
    expect(retried).toMatchObject({ state: 'disabled', managedCount: 0 })
    expect(sim.spaceByName(BOTS_SPACE_NAME)!.tabs.flatMap((tab) => tab.terminals.map((t) => t.terminal))).toEqual([
      't_manual',
      't_anon',
      't_keep_user',
    ])

    const offline = new HerdrSimulator()
    offline.failWhen = (args) => args[0] === 'ls'
    const getBots = vi.fn(async () => [sampleBot('odela', 't9n')])
    const { integration: offlineIntegration } = makeTestIntegration(offline, {
      getPreferences: () => prefs(false),
      getBots,
    })
    const unavailable = await offlineIntegration.sync()
    expect(unavailable).toMatchObject({ state: 'disabled', managedCount: 0 })
    expect(unavailable.message).toContain('未运行')
    expect(getBots).not.toHaveBeenCalled()
  })
})
