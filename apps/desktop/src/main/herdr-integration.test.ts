import { describe, expect, it, vi } from 'vitest'
import { HerdrIntegration } from './herdr-integration'
import {
  BOTS_SPACE_NAME,
  HerdrSimulator,
  WORKSPACE_ROOT,
  prefs,
  sampleBot,
} from './herdr-test-fixtures'
import { addDefaultUserSpace, makeTestIntegration } from './herdr-integration-fixtures'

describe('HerdrIntegration dedicated space', () => {
  it('creates odela bots space, keeps Bot tabs, removes only its initial shell tab, and restores active view', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    const { integration, statuses } = makeTestIntegration(sim, {
      getBots: async () => [sampleBot('odela', 't7'), sampleBot('nimbus', 't8')],
      now: () => '2026-12-24T00:00:00.000Z',
    })
    const status = await integration.sync()
    expect(status).toMatchObject({
      state: 'synced',
      managedCount: 2,
      message: `已在 ${BOTS_SPACE_NAME} 中显示 2 个 Bot 终端`,
      lastSyncAt: '2026-12-24T00:00:00.000Z',
    })
    expect(statuses.length).toBeGreaterThan(0)
    expect(sim.calls).toEqual([
      ['ls'],
      ['do', 'space.new', '--name', BOTS_SPACE_NAME, '--folder', WORKSPACE_ROOT, '--focus', 'false'],
      ['do', 'space.select', '--id', 'sp_odela1'],
      ['do', 'terminal.keep', '--terminal', 't7', '--place', 'tab'],
      ['do', 'terminal.keep', '--terminal', 't8', '--place', 'tab'],
      ['do', 'tab.close', '--id', 'tb_shell1', '--confirmed', 'true'],
      ['do', 'space.select', '--id', 'sp_user'],
      ['do', 'tab.select', '--id', 'tb_user'],
    ])
    const target = sim.spaceByName(BOTS_SPACE_NAME)!
    expect(target.folder).toBe(WORKSPACE_ROOT)
    expect(target.tabs.map((tab) => tab.terminals[0]?.terminal)).toEqual(['t7', 't8'])
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.activeTabId()).toBe('tb_user')
    const user = sim.spaces.find((space) => space.id === 'sp_user')!
    expect(user.tabs.flatMap((tab) => tab.terminals.map((t) => t.terminal))).toEqual([
      't_user',
      't_other',
    ])
  })

  it('is idempotent when desired terminals are already in target space; disable parks owned and keeps space', async () => {
    const sim = new HerdrSimulator()
    sim.addUserSpace({
      id: 'sp_user',
      name: 'buddy-bot',
      folder: 'D:/dev/rmz',
      active: true,
      tabs: [
        { id: 'tb_user', name: '1', active: true, terminals: [{ terminal: 't_user', pane: 'pane_u' }] },
      ],
    })
    sim.addUserSpace({
      id: 'sp_odela',
      name: BOTS_SPACE_NAME,
      folder: WORKSPACE_ROOT,
      active: false,
      tabs: [
        {
          id: 'tb_bot',
          name: 't7',
          active: true,
          terminals: [{ terminal: 't7', pane: 'pane_t7' }],
        },
      ],
    })
    let enabled = true
    const { integration } = makeTestIntegration(sim, {
      getPreferences: () => prefs(enabled),
      getBots: async () => [sampleBot('odela', 't7')],
    })
    expect(await integration.sync()).toMatchObject({ state: 'synced', managedCount: 1 })
    expect(sim.calls).toEqual([['ls']])
    expect(sim.activeSpaceId()).toBe('sp_user')

    enabled = false
    expect(await integration.sync()).toMatchObject({ state: 'disabled', managedCount: 0 })
    expect(sim.commandCalls('terminal.park')).toEqual([
      ['do', 'terminal.park', '--terminal', 't7'],
    ])
    expect(sim.spaceByName(BOTS_SPACE_NAME)).toBeTruthy()
    expect(sim.spaces.find((space) => space.id === 'sp_user')!.tabs[0].terminals[0].terminal).toBe(
      't_user',
    )

    enabled = true
    const reenabled = await integration.sync()
    expect(reenabled).toMatchObject({ state: 'synced', managedCount: 1 })
    expect(sim.commandCalls('terminal.keep').length).toBe(1)
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.activeTabId()).toBe('tb_user')
  })

  it('migrates Bot terminal from user space to existing dedicated space (park then keep) without touching other tabs', async () => {
    const sim = new HerdrSimulator()
    sim.addUserSpace({
      id: 'sp_user',
      name: 'buddy-bot',
      folder: 'D:/dev/rmz',
      active: true,
      tabs: [
        {
          id: 'tb_mixed',
          name: '1',
          active: true,
          terminals: [
            { terminal: 't_user', pane: 'pane_u' },
            { terminal: 't7', pane: 'pane_t7' },
          ],
        },
        {
          id: 'tb_other',
          name: '2',
          active: false,
          terminals: [{ terminal: 't_other', pane: 'pane_o' }],
        },
      ],
    })
    sim.addUserSpace({
      id: 'sp_odela',
      name: BOTS_SPACE_NAME,
      folder: WORKSPACE_ROOT,
      active: false,
      tabs: [
        { id: 'tb_existing', name: 'old', active: true, terminals: [] },
      ],
    })
    const { integration } = makeTestIntegration(sim, {
      getBots: async () => [sampleBot('odela', 't7')],
    })
    const status = await integration.sync()
    expect(status).toMatchObject({ state: 'synced', managedCount: 1 })
    expect(sim.calls).toEqual([
      ['ls'],
      ['do', 'terminal.park', '--terminal', 't7'],
      ['do', 'space.select', '--id', 'sp_odela'],
      ['do', 'terminal.keep', '--terminal', 't7', '--place', 'tab'],
      ['do', 'space.select', '--id', 'sp_user'],
      ['do', 'tab.select', '--id', 'tb_mixed'],
    ])
    expect(sim.commandCalls('space.new')).toEqual([])
    expect(sim.commandCalls('tab.close')).toEqual([])
    const user = sim.spaces.find((space) => space.id === 'sp_user')!
    expect(user.tabs.map((tab) => tab.id)).toEqual(['tb_mixed', 'tb_other'])
    expect(user.tabs[0].terminals.map((t) => t.terminal)).toEqual(['t_user'])
    expect(user.tabs[1].terminals[0].terminal).toBe('t_other')
    const target = sim.spaceByName(BOTS_SPACE_NAME)!
    expect(target.tabs.flatMap((tab) => tab.terminals.map((t) => t.terminal)).sort()).toEqual([
      't7',
    ])
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.activeTabId()).toBe('tb_mixed')
  })

  it('restores tab only when user already is on target space before keep', async () => {
    const sim = new HerdrSimulator()
    sim.addUserSpace({
      id: 'sp_odela',
      name: BOTS_SPACE_NAME,
      folder: WORKSPACE_ROOT,
      active: true,
      tabs: [
        { id: 'tb_existing', name: 'bot', active: true, terminals: [{ terminal: 't7', pane: 'pane_t7' }] },
        { id: 'tb_second', name: 'other', active: false, terminals: [] },
      ],
    })
    const { integration } = makeTestIntegration(sim, {
      getBots: async () => [sampleBot('odela', 't7'), sampleBot('nimbus', 't8')],
    })
    expect(await integration.sync()).toMatchObject({ state: 'synced', managedCount: 2 })
    expect(sim.calls).toEqual([
      ['ls'],
      ['do', 'terminal.keep', '--terminal', 't8', '--place', 'tab'],
      ['do', 'tab.select', '--id', 'tb_existing'],
    ])
    expect(sim.activeSpaceId()).toBe('sp_odela')
    expect(sim.activeTabId()).toBe('tb_existing')
  })

  it('does not create a space when there are no desired Bot terminals', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    const { integration } = makeTestIntegration(sim, { getBots: async () => [] })
    const status = await integration.sync()
    expect(status).toMatchObject({ state: 'synced', managedCount: 0 })
    expect(status.message).toContain('没有需要显示')
    expect(sim.calls).toEqual([['ls']])
    expect(sim.spaceByName(BOTS_SPACE_NAME)).toBeUndefined()
    expect(sim.activeSpaceId()).toBe('sp_user')
  })

  it('parks old owned tabs on terminal_ref change and Bot delete, leaving space and user tabs intact', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    let bots = [sampleBot('odela', 't7'), sampleBot('nimbus', 't8')]
    const { integration } = makeTestIntegration(sim, { getBots: async () => bots })
    await integration.sync()
    expect(integration.getStatus()).toMatchObject({ managedCount: 2 })

    bots = [sampleBot('odela', 't9')]
    const changed = await integration.sync()
    expect(changed).toMatchObject({ state: 'synced', managedCount: 1 })
    expect(sim.commandCalls('terminal.park')).toEqual([
      ['do', 'terminal.park', '--terminal', 't7'],
      ['do', 'terminal.park', '--terminal', 't8'],
    ])
    expect(sim.spaceByName(BOTS_SPACE_NAME)!.tabs.flatMap((t) => t.terminals.map((x) => x.terminal))).toEqual(['t9'])
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.activeTabId()).toBe('tb_user')

    bots = []
    const cleared = await integration.sync()
    expect(cleared).toMatchObject({ state: 'synced', managedCount: 0 })
    expect(sim.commandCalls('terminal.park').at(-1)).toEqual(['do', 'terminal.park', '--terminal', 't9'])
    expect(sim.spaceByName(BOTS_SPACE_NAME)).toBeTruthy()
    expect(sim.spaces.find((space) => space.id === 'sp_user')!.tabs[1].terminals[0].terminal).toBe('t_other')
  })
})
