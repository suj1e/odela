import { describe, expect, it, vi } from 'vitest'
import {
  HerdrIntegration,
  computePlacementPlan,
  parseHerdrLayout,
} from './herdr-integration'
import type { HerdrCommandResult } from './herdr-cli'
import { fakeRunner, layoutJson, prefs, sampleBot } from './herdr-test-fixtures'

describe('herdr-app integration pure helpers', () => {
  it('parses ls layout panes including nested sub_agents and ignores hidden/no-pane terminals', () => {
    expect([...parseHerdrLayout(layoutJson(['t7', 't2b']))!].sort()).toEqual(
      ['t-parent', 't2b', 't7'].sort(),
    )
    expect(parseHerdrLayout('not json')).toBeNull()
    expect(parseHerdrLayout('{}')).toBeNull()
    expect(parseHerdrLayout('{"spaces":{}}')).toBeNull()
  })

  it('computes idempotent placement: only keep missing desired and park owned undesired in panes', () => {
    expect(
      computePlacementPlan({
        desired: ['t7', 't8', 't7', ''],
        panes: new Set(['t6', 't8', 't-user']),
        owned: new Set(['t6', 't8', 't-gone']),
      }),
    ).toEqual({ keep: ['t7'], park: ['t6'], forget: ['t-gone'] })
  })
})

describe('HerdrIntegration sync behavior', () => {
  it('keeps desired Bot terminals as tabs, is idempotent, and never touches user panes', async () => {
    const runner = fakeRunner(['t_user'])
    const onStatus = vi.fn()
    const integration = new HerdrIntegration({
      getPreferences: () => prefs(true),
      getBots: async () => [sampleBot('odela', 't7'), sampleBot('nimbus', 't8')],
      run: runner.run,
      now: () => '2026-12-24T00:00:00.000Z',
      onStatus,
    })
    const first = await integration.sync()
    expect(runner.keepCalls).toEqual(['t7', 't8'])
    expect(runner.parkCalls).toEqual([])
    expect(first).toMatchObject({
      state: 'synced',
      managedCount: 2,
      lastSyncAt: '2026-12-24T00:00:00.000Z',
    })
    expect(first.message).toContain('2 个 Bot 终端')
    expect(runner.panes.has('t_user')).toBe(true)
    expect(onStatus).toHaveBeenCalled()

    runner.calls.length = 0
    const second = await integration.sync()
    expect(second).toMatchObject({ state: 'synced', managedCount: 2 })
    expect(runner.calls).toEqual([['ls']])
    for (const args of runner.calls) {
      expect(args[0]).toBe('ls')
    }
  })

  it('parks only owned terminals on disable and re-keeps when enabled again', async () => {
    const runner = fakeRunner(['t_user'])
    let enabled = true
    const integration = new HerdrIntegration({
      getPreferences: () => prefs(enabled),
      getBots: async () => [sampleBot('odela', 't7'), sampleBot('nimbus', 't8')],
      run: runner.run,
    })
    await integration.sync()
    expect(runner.keepCalls).toEqual(['t7', 't8'])

    enabled = false
    const disabled = await integration.sync()
    expect(disabled.state).toBe('disabled')
    expect(disabled.managedCount).toBe(0)
    expect(runner.parkCalls).toEqual(['t7', 't8'])
    expect(runner.panes.has('t_user')).toBe(true)
    expect(runner.panes.size).toBe(1)

    runner.calls.length = 0
    const again = await integration.sync()
    expect(again.state).toBe('disabled')
    expect(runner.calls).toEqual([])

    enabled = true
    const reenabled = await integration.sync()
    expect(reenabled).toMatchObject({ state: 'synced', managedCount: 2 })
    expect(runner.parkCalls).toEqual(['t7', 't8'])
  })

  it('does not claim/park a terminal that already had a user pane', async () => {
    const runner = fakeRunner(['t7'])
    let enabled = true
    const integration = new HerdrIntegration({
      getPreferences: () => prefs(enabled),
      getBots: async () => [sampleBot('odela', 't7')],
      run: runner.run,
    })
    const synced = await integration.sync()
    expect(synced).toMatchObject({ state: 'synced', managedCount: 0 })
    expect(runner.keepCalls).toEqual([])

    enabled = false
    await integration.sync()
    expect(runner.parkCalls).toEqual([])
    expect(runner.panes.has('t7')).toBe(true)
  })

  it('parks old owned terminal and keeps replacement when terminal_ref changes; parks on bot delete', async () => {
    const runner = fakeRunner(['t_user'])
    let bots = [sampleBot('odela', 't7'), sampleBot('nimbus', 't8')]
    const integration = new HerdrIntegration({
      getPreferences: () => prefs(true),
      getBots: async () => bots,
      run: runner.run,
    })
    await integration.sync()
    expect(runner.keepCalls).toEqual(['t7', 't8'])

    bots = [sampleBot('odela', 't9')]
    const changed = await integration.sync()
    expect(changed).toMatchObject({ state: 'synced', managedCount: 1 })
    expect(runner.parkCalls).toEqual(['t7', 't8'])
    expect(runner.keepCalls).toEqual(['t7', 't8', 't9'])
    expect(runner.panes.has('t_user')).toBe(true)
    expect(runner.panes.has('t9')).toBe(true)
  })

  it('degrades silently to unavailable when herdr-app is not running / CLI fails', async () => {
    const runner = fakeRunner([], { ls: () => ({ ok: false, stdout: '', errorCode: 'ENOENT' }) })
    const getBots = vi.fn(async () => [sampleBot('odela', 't7')])
    const integration = new HerdrIntegration({
      getPreferences: () => prefs(true),
      getBots,
      run: runner.run,
    })
    const status = await integration.sync()
    expect(status).toMatchObject({ state: 'unavailable', managedCount: 0 })
    expect(status.message).toContain('herdr-app 未运行')
    expect(runner.calls).toEqual([['ls']])
    expect(getBots).not.toHaveBeenCalled()
  })

  it('reports invalid layout/getBots/keep/park failures without faking success and retries', async () => {
    const invalid = new HerdrIntegration({
      getPreferences: () => prefs(true),
      getBots: async () => [],
      run: async () => ({ ok: true, stdout: 'oops' }),
    })
    expect((await invalid.sync()).state).toBe('error')

    const botsFail = new HerdrIntegration({
      getPreferences: () => prefs(true),
      getBots: async () => {
        throw new Error('daemon down')
      },
      run: async () => ({ ok: true, stdout: layoutJson([]) }),
    })
    expect((await botsFail.sync()).state).toBe('error')
    expect((await botsFail.sync()).message).toContain('无法读取 Bot 列表')

    let failKeep = true
    const runner = fakeRunner([], {
      keep: () => (failKeep ? { ok: false, stdout: '', errorCode: 'EXIT' } : undefined),
    })
    const integration = new HerdrIntegration({
      getPreferences: () => prefs(true),
      getBots: async () => [sampleBot('odela', 't7')],
      run: runner.run,
    })
    const failed = await integration.sync()
    expect(failed).toMatchObject({ state: 'error', managedCount: 0 })
    expect(failed.message).toContain('失败')
    failKeep = false
    const retried = await integration.sync()
    expect(retried).toMatchObject({ state: 'synced', managedCount: 1 })
    expect(runner.keepCalls).toEqual(['t7', 't7'])

    let failPark = true
    const parkRunner = fakeRunner(['t_user'], {
      park: () => (failPark ? { ok: false, stdout: '', errorCode: 'EXIT' } : undefined),
    })
    let enabled = true
    const parkIntegration = new HerdrIntegration({
      getPreferences: () => prefs(enabled),
      getBots: async () => [sampleBot('odela', 't7')],
      run: parkRunner.run,
    })
    await parkIntegration.sync()
    enabled = false
    const parkFailed = await parkIntegration.sync()
    expect(parkFailed.state).toBe('error')
    expect(parkFailed.managedCount).toBe(1)
    failPark = false
    const parkRetried = await parkIntegration.sync()
    expect(parkRetried.state).toBe('disabled')
    expect(parkRunner.parkCalls).toEqual(['t7', 't7'])
    expect(parkRunner.panes.has('t_user')).toBe(true)
  })

  it('when disabled with tracked terminals and unavailable CLI, stays disabled and retries parking later', async () => {
    let available = true
    const base = fakeRunner([])
    const run = vi.fn(async (args: readonly string[]) => {
      if (!available) return { ok: false, stdout: '', errorCode: 'ENOENT' }
      return base.run(args)
    })
    let enabled = true
    const integration = new HerdrIntegration({
      getPreferences: () => prefs(enabled),
      getBots: async () => [sampleBot('odela', 't7')],
      run,
    })
    await integration.sync()
    enabled = false
    available = false
    const off = await integration.sync()
    expect(off.state).toBe('disabled')
    expect(off.message).toContain('未运行')
    expect(off.managedCount).toBe(1)

    available = true
    const retry = await integration.sync()
    expect(retry).toMatchObject({ state: 'disabled', managedCount: 0 })
    expect(base.parkCalls).toEqual(['t7'])
    expect(base.panes.has('t7')).toBe(false)
  })
})
