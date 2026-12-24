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

describe('HerdrIntegration failure and fallback paths', () => {
  it('degrades to unavailable when herdr-app ls fails without reading bots/workspace', async () => {
    const sim = new HerdrSimulator()
    sim.failWhen = (args) => args[0] === 'ls'
    const getBots = vi.fn(async () => [sampleBot('odela', 't7')])
    const getWorkspaceRoot = vi.fn(async () => WORKSPACE_ROOT)
    const { integration } = makeTestIntegration(sim, { getBots, getWorkspaceRoot })
    const status = await integration.sync()
    expect(status).toMatchObject({ state: 'unavailable', managedCount: 0 })
    expect(status.message).toContain('herdr-app 未运行')
    expect(getBots).not.toHaveBeenCalled()
    expect(getWorkspaceRoot).not.toHaveBeenCalled()
    expect(sim.calls).toEqual([['ls']])
  })

  it('reports invalid layout, getBots and workspace root failures without creating anything', async () => {
    const invalidSim = new HerdrSimulator()
    const invalid = new HerdrIntegration({
      getPreferences: () => prefs(true),
      getBots: async () => [],
      getWorkspaceRoot: async () => WORKSPACE_ROOT,
      run: async () => ({ ok: true, stdout: 'oops' }),
    })
    expect((await invalid.sync()).state).toBe('error')

    const botsSim = new HerdrSimulator()
    addDefaultUserSpace(botsSim)
    const botsFail = makeTestIntegration(botsSim, {
      getBots: async () => {
        throw new Error('daemon down')
      },
    })
    const botsStatus = await botsFail.integration.sync()
    expect(botsStatus.state).toBe('error')
    expect(botsStatus.message).toContain('无法读取 Bot 列表')
    expect(botsSim.commandCalls('space.new')).toEqual([])

    const rootSim = new HerdrSimulator()
    addDefaultUserSpace(rootSim)
    const rootFail = makeTestIntegration(rootSim, {
      getWorkspaceRoot: async () => {
        throw new Error('no config')
      },
    })
    const rootStatus = await rootFail.integration.sync()
    expect(rootStatus.state).toBe('error')
    expect(rootStatus.message).toContain('工作空间路径')
    expect(rootSim.calls).toEqual([['ls']])
  })

  it('reports space.new failure and restores active view even when keep fails', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    sim.failWhen = (args) => args[1] === 'space.new'
    const failedCreate = makeTestIntegration(sim)
    const status = await failedCreate.integration.sync()
    expect(status.state).toBe('error')
    expect(status.message).toContain('无法创建')
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.commandCalls('space.select')).toEqual([])

    const sim2 = new HerdrSimulator()
    addDefaultUserSpace(sim2)
    sim2.failWhen = (args) => args[1] === 'terminal.keep'
    const failedKeep = makeTestIntegration(sim2)
    const keepStatus = await failedKeep.integration.sync()
    expect(keepStatus.state).toBe('error')
    expect(keepStatus.message).toContain('失败')
    expect(sim2.commandCalls('space.select')).toEqual([
      ['do', 'space.select', '--id', 'sp_odela1'],
      ['do', 'space.select', '--id', 'sp_user'],
    ])
    expect(sim2.commandCalls('tab.select')).toEqual([['do', 'tab.select', '--id', 'tb_user']])
    expect(sim2.activeSpaceId()).toBe('sp_user')
    expect(sim2.activeTabId()).toBe('tb_user')
    expect(sim2.spaceByName(BOTS_SPACE_NAME)!.tabs.map((tab) => tab.id)).toEqual(['tb_shell1'])
  })

  it('reports restore failure and still attempts restore after partial failures', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    let failRestore = false
    sim.failWhen = (args) => failRestore && args[1] === 'space.select' && args[3] === 'sp_user'
    failRestore = true
    const { integration } = makeTestIntegration(sim)
    const status = await integration.sync()
    expect(status.state).toBe('error')
    expect(status.message).toContain('原显示')
    expect(sim.commandCalls('space.select').length).toBe(2)
  })

  it('retries initial shell tab cleanup after a failed keep and does not close last tab on first failure', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    let failKeep = true
    sim.failWhen = (args) => failKeep && args[1] === 'terminal.keep'
    const { integration } = makeTestIntegration(sim)
    const first = await integration.sync()
    expect(first.state).toBe('error')
    const target = sim.spaceByName(BOTS_SPACE_NAME)!
    expect(target.tabs.map((tab) => tab.id)).toEqual(['tb_shell1'])
    expect(sim.commandCalls('tab.close')).toEqual([])
    expect(sim.activeSpaceId()).toBe('sp_user')

    failKeep = false
    const second = await integration.sync()
    expect(second).toMatchObject({ state: 'synced', managedCount: 1 })
    expect(sim.commandCalls('tab.close')).toEqual([
      ['do', 'tab.close', '--id', 'tb_shell1', '--confirmed', 'true'],
    ])
    expect(sim.spaceByName(BOTS_SPACE_NAME)!.tabs.map((tab) => tab.terminals[0].terminal)).toEqual([
      't7',
    ])
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.activeTabId()).toBe('tb_user')
  })

  it('drops stale pending initial tab when the user already closed it', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    let failKeep = true
    sim.failWhen = (args) => failKeep && args[1] === 'terminal.keep'
    const { integration } = makeTestIntegration(sim)
    expect((await integration.sync()).state).toBe('error')
    const target = sim.spaceByName(BOTS_SPACE_NAME)!
    target.tabs = []
    failKeep = false
    const status = await integration.sync()
    expect(status).toMatchObject({ state: 'synced', managedCount: 1 })
    expect(sim.commandCalls('tab.close')).toEqual([])
    expect(target.tabs.flatMap((tab) => tab.terminals.map((x) => x.terminal))).toEqual(['t7'])
    expect(sim.activeSpaceId()).toBe('sp_user')
    expect(sim.activeTabId()).toBe('tb_user')
  })

  it('keeps space but parks only owned Bot terminals on disable, and retains ownership when unavailable', async () => {
    const sim = new HerdrSimulator()
    addDefaultUserSpace(sim)
    let enabled = true
    let available = true
    const baseHandle = sim.run
    sim.run = vi.fn(async (args: readonly string[]) => {
      if (!available) return { ok: false, stdout: '', errorCode: 'ENOENT' } as const
      return baseHandle(args)
    })
    const { integration } = makeTestIntegration(sim, {
      getPreferences: () => prefs(enabled),
      getBots: async () => [sampleBot('odela', 't7')],
    })
    await integration.sync()
    expect(sim.activeSpaceId()).toBe('sp_user')

    enabled = false
    available = false
    const offUnavailable = await integration.sync()
    expect(offUnavailable.state).toBe('disabled')
    expect(offUnavailable.managedCount).toBe(1)
    expect(offUnavailable.message).toContain('未运行')

    available = true
    const offRetry = await integration.sync()
    expect(offRetry).toMatchObject({ state: 'disabled', managedCount: 0 })
    expect(sim.spaceByName(BOTS_SPACE_NAME)).toBeTruthy()
    expect(sim.spaces.find((space) => space.id === 'sp_user')!.tabs[0].terminals[0].terminal).toBe(
      't_user',
    )
  })
})
