import { describe, expect, it } from 'vitest'
import {
  computePlacementPlan,
  desiredTerminalRefs,
  findBotsSpace,
  findBotsSpaceTerminals,
  normalizeSpaceFolder,
  parseHerdrLayout,
  parseHerdrSpaceLayout,
  parseSpaceNewOutput,
} from './herdr-layout'
import { BOTS_SPACE_NAME, sampleBot, WORKSPACE_ROOT } from './herdr-test-fixtures'

function layout(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    spaces: [
      {
        id: 'sp_user',
        name: 'buddy-bot',
        folder: 'D:/dev/rmz',
        active: true,
        tabs: [
          {
            id: 'tb_user',
            active: true,
            terminals: [
              { terminal: 't_user', pane: 'pane_user', sub_agents: [{ terminal: 't_sub', pane: 'pane_sub' }] },
              { terminal: 't_hidden', pane: null },
            ],
          },
        ],
      },
      {
        id: 'sp_odela',
        name: BOTS_SPACE_NAME,
        folder: 'c:\\users\\me\\odela-workspace/',
        active: false,
        tabs: [
          {
            id: 'tb_bot',
            name: 'odela',
            active: true,
            terminals: [
              { terminal: 't7', pane: 'pane_t7', name: 'odela' },
              { terminal: 't_hidden_bot', pane: null, name: 'nimbus' },
            ],
          },
        ],
      },
      ...((overrides.extraSpaces as unknown[]) ?? []),
    ],
  })
}

describe('herdr layout parsing and space matching', () => {
  it('parses spaces, active space/tab, pane locations including nested sub_agents', () => {
    const state = parseHerdrSpaceLayout(layout())
    expect(state).not.toBeNull()
    expect(state?.activeSpaceId).toBe('sp_user')
    expect(state?.activeTabId).toBe('tb_user')
    expect([...state!.panes].sort()).toEqual(['t7', 't_sub', 't_user'])
    expect(state?.locations.get('t7')).toMatchObject({ spaceId: 'sp_odela', tabId: 'tb_bot', hasPane: true })
    expect(state?.spaces[1].tabs[0]).toMatchObject({ name: 'odela' })
    expect(state?.spaces[1].tabs[0].terminals[0]).toMatchObject({
      terminal: 't7',
      pane: 'pane_t7',
      name: 'odela',
    })
    expect(state?.locations.has('t_hidden')).toBe(false)
    expect(parseHerdrLayout(layout())?.has('t_sub')).toBe(true)
    expect(parseHerdrSpaceLayout('not json')).toBeNull()
    expect(parseHerdrSpaceLayout('{}')).toBeNull()
  })

  it('matches dedicated space by fixed name + normalized workspace folder', () => {
    const state = parseHerdrSpaceLayout(layout())!
    expect(findBotsSpace(state, BOTS_SPACE_NAME, 'C:/Users/me/odela-workspace')?.id).toBe('sp_odela')
    expect(findBotsSpace(state, BOTS_SPACE_NAME, '/other/root')).toBeNull()
    expect(findBotsSpace(state, 'other', WORKSPACE_ROOT)).toBeNull()
    expect(normalizeSpaceFolder('C:\\Users\\me\\odela-workspace/')).toBe(
      normalizeSpaceFolder('C:/Users/me/odela-workspace'),
    )
  })

  it('identifies Bot terminals in the dedicated space by terminal_ref or terminal name', () => {
    const state = parseHerdrSpaceLayout(layout())!
    const space = findBotsSpace(state, BOTS_SPACE_NAME, WORKSPACE_ROOT)!
    expect(findBotsSpaceTerminals(space, [sampleBot('b1', 't7')])).toEqual(['t7'])
    expect(findBotsSpaceTerminals(space, [{ ...sampleBot('b1', 't99'), name: 'odela' }])).toEqual([
      't7',
    ])
    expect(findBotsSpaceTerminals(space, [sampleBot('nimbus', 't99')])).toEqual([])
    expect(findBotsSpaceTerminals(space, [])).toEqual([])
  })

  it('computes placement plans: adopt target, keep missing, migrate non-target, park/forget owned', () => {
    const state = parseHerdrSpaceLayout(layout())!
    const plan = computePlacementPlan({
      desired: ['t7', 't8', 't9'],
      layout: state,
      targetSpaceId: 'sp_odela',
      owned: new Set(['t7', 't_user', 't_gone']),
    })
    expect(plan.adopt).toEqual(['t7'])
    expect(plan.keep.sort()).toEqual(['t8', 't9'])
    expect(plan.migrate).toEqual([])
    expect(plan.park).toEqual(['t_user'])
    expect(plan.forget).toEqual(['t_gone'])

    const migrated = computePlacementPlan({
      desired: ['t_user', 't9'],
      layout: state,
      targetSpaceId: 'sp_odela',
      owned: new Set(),
    })
    expect(migrated.adopt).toEqual([])
    expect(migrated.keep.sort()).toEqual(['t9', 't_user'])
    expect(migrated.migrate).toEqual(['t_user'])

    const nested = computePlacementPlan({
      desired: ['t_sub', 't9'],
      layout: state,
      targetSpaceId: 'sp_odela',
      owned: new Set(['t_sub']),
    })
    expect(nested.adopt).toEqual([])
    expect(nested.keep).toEqual(['t9'])
    expect(nested.park).toEqual([])
  })

  it('parses space.new output and extracts desired terminal refs', () => {
    expect(parseSpaceNewOutput('{"space":"sp1","tab":"tb1","terminal":"t1"}')).toEqual({
      spaceId: 'sp1',
      initialTabId: 'tb1',
    })
    expect(parseSpaceNewOutput('{"space":"sp1"}')).toEqual({ spaceId: 'sp1' })
    expect(parseSpaceNewOutput('{"tab":"tb1"}')).toBeNull()
    expect(parseSpaceNewOutput('oops')).toBeNull()
    expect(
      desiredTerminalRefs([
        sampleBot('a', 't7'),
        sampleBot('b', ' '),
        sampleBot('c', 't8'),
        sampleBot('a2', 't7'),
      ]),
    ).toEqual(['t7', 't8', 't7'])
  })
})
