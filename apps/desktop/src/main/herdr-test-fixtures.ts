import { vi } from 'vitest'
import type { Preferences } from '@shared/preferences'
import type { Bot } from '@shared/protocol'
import { DEFAULT_PREFERENCES } from '@shared/preferences'
import type { HerdrCommandResult } from './herdr-cli'
import { HerdrIntegration } from './herdr-integration'

export const WORKSPACE_ROOT = 'C:/Users/me/odela-workspace'
export const BOTS_SPACE_NAME = 'odela bots'

export const sampleBot = (id: string, terminalRef: string): Bot => ({
  id,
  name: id,
  color: '#3ecf9a',
  avatar: 'blob-0',
  workspace: `${WORKSPACE_ROOT}/${id}`,
  agent: 'pi',
  terminal_ref: terminalRef,
  created_at: '2026-12-23T08:00:00.000Z',
  status: 'idle',
  last_message: null,
  unread_count: 0,
  last_read_message_id: null,
})

export const prefs = (showBotInHerdrApp = true): Preferences => ({
  ...DEFAULT_PREFERENCES,
  showBotInHerdrApp,
})

interface SimTerminal {
  terminal: string
  pane: string | null
  name?: string | null
}

export interface SimTab {
  id: string
  name: string
  active: boolean
  terminals: SimTerminal[]
}

export interface SimSpace {
  id: string
  name: string
  folder: string
  active: boolean
  tabs: SimTab[]
}

/** 内存版 herdr-app CLI 模拟器（只用于单测；不支持的命令返回失败）。 */
export class HerdrSimulator {
  spaces: SimSpace[] = []
  calls: string[][] = []
  failWhen: ((args: readonly string[]) => boolean) | null = null
  private seq = 0

  constructor(initial: SimSpace[] = []) {
    this.spaces = initial.map((space) => ({
      ...space,
      tabs: space.tabs.map((tab) => ({ ...tab, terminals: tab.terminals.map((t) => ({ ...t })) })),
    }))
  }

  addUserSpace(options: { id?: string; name?: string; folder?: string; active?: boolean; tabs?: SimTab[] } = {}) {
    const id = options.id ?? `sp_user${++this.seq}`
    const active = options.active ?? this.spaces.length === 0
    if (active) for (const space of this.spaces) space.active = false
    const tabs = options.tabs ?? [
      {
        id: `tb_user${++this.seq}`,
        name: '1',
        active: true,
        terminals: [{ terminal: `t_user${this.seq}`, pane: `pane_user${this.seq}` }],
      },
    ]
    const space: SimSpace = {
      id,
      name: options.name ?? 'buddy-bot',
      folder: options.folder ?? 'D:/dev/rmz',
      active,
      tabs,
    }
    this.spaces.push(space)
    return space
  }

  activeSpaceId(): string | null {
    return this.spaces.find((space) => space.active)?.id ?? null
  }

  activeTabId(): string | null {
    const active = this.spaces.find((space) => space.active)
    return active?.tabs.find((tab) => tab.active)?.id ?? active?.tabs[0]?.id ?? null
  }

  spaceByName(name: string): SimSpace | undefined {
    return this.spaces.find((space) => space.name === name)
  }

  allTerminals(): string[] {
    return this.spaces.flatMap((space) => space.tabs.flatMap((tab) => tab.terminals.map((t) => t.terminal)))
  }

  private layoutJson(): string {
    return JSON.stringify({
      spaces: this.spaces.map((space) => ({
        id: space.id,
        name: space.name,
        folder: space.folder,
        active: space.active,
        tabs: space.tabs.map((tab) => ({
          id: tab.id,
          name: tab.name,
          active: tab.active,
          terminals: tab.terminals.map((terminal) => ({
            terminal: terminal.terminal,
            pane: terminal.pane,
            name: terminal.name ?? null,
            status: 'idle',
            sub_agents: [],
          })),
        })),
      })),
    })
  }

  private setActiveSpace(spaceId: string): void {
    for (const space of this.spaces) space.active = space.id === spaceId
  }

  private setActiveTab(space: SimSpace, tabId: string): void {
    for (const tab of space.tabs) tab.active = tab.id === tabId
  }

  private findTerminal(terminal: string): { space: SimSpace; tab: SimTab } | null {
    for (const space of this.spaces) {
      for (const tab of space.tabs) {
        if (tab.terminals.some((item) => item.terminal === terminal)) return { space, tab }
      }
    }
    return null
  }

  private handle(args: readonly string[]): HerdrCommandResult {
    if (this.failWhen?.(args)) return { ok: false, stdout: '', errorCode: 'EEXEC' }
    if (args[0] === 'ls') return { ok: true, stdout: this.layoutJson() }
    if (args[0] !== 'do') return { ok: false, stdout: '', errorCode: 'EUNKNOWN' }
    const command = args[1]
    const value = (flag: string): string | undefined => {
      const index = args.indexOf(flag)
      return index >= 0 ? args[index + 1] : undefined
    }
    if (command === 'space.new') {
      const id = `sp_odela${++this.seq}`
      const tabId = `tb_shell${this.seq}`
      const terminalId = `t_shell${this.seq}`
      const hasActive = this.spaces.some((space) => space.active)
      const space: SimSpace = {
        id,
        name: value('--name') ?? '',
        folder: value('--folder') ?? '',
        active: !hasActive,
        tabs: [
          {
            id: tabId,
            name: '1',
            active: true,
            terminals: [{ terminal: terminalId, pane: `pane_${terminalId}`, name: null }],
          },
        ],
      }
      this.spaces.push(space)
      return { ok: true, stdout: JSON.stringify({ space: id, tab: tabId, terminal: terminalId }) }
    }
    if (command === 'space.select') {
      const id = value('--id')
      const space = this.spaces.find((item) => item.id === id)
      if (!space) return { ok: false, stdout: '', errorCode: 'ENOENT' }
      this.setActiveSpace(space.id)
      const activeTab = space.tabs.find((tab) => tab.active) ?? space.tabs[0]
      if (activeTab) this.setActiveTab(space, activeTab.id)
      return { ok: true, stdout: JSON.stringify({ space: space.id }) }
    }
    if (command === 'tab.select') {
      const id = value('--id')
      for (const space of this.spaces) {
        const tab = space.tabs.find((item) => item.id === id)
        if (tab) {
          this.setActiveSpace(space.id)
          this.setActiveTab(space, tab.id)
          return { ok: true, stdout: JSON.stringify({ space: space.id, tab: tab.id }) }
        }
      }
      return { ok: false, stdout: '', errorCode: 'ENOENT' }
    }
    if (command === 'tab.close') {
      const id = value('--id')
      for (const space of this.spaces) {
        const index = space.tabs.findIndex((tab) => tab.id === id)
        if (index === -1) continue
        space.tabs.splice(index, 1)
        if (space.tabs.length === 0) {
          this.spaces = this.spaces.filter((item) => item.id !== space.id)
          if (space.active) {
            const next = this.spaces[0]
            if (next) this.setActiveSpace(next.id)
          }
        } else if (space.tabs.every((tab) => !tab.active)) {
          this.setActiveTab(space, space.tabs[0].id)
        }
        return { ok: true, stdout: JSON.stringify({ closed: id }) }
      }
      return { ok: false, stdout: '', errorCode: 'ENOENT' }
    }
    if (command === 'terminal.keep') {
      const terminal = value('--terminal')
      const active = this.spaces.find((space) => space.active)
      if (!terminal || !active) return { ok: false, stdout: '', errorCode: 'ENOENT' }
      const existing = this.findTerminal(terminal)
      if (existing) return { ok: false, stdout: '', errorCode: 'EBUSY' }
      const tabId = `tb_keep${++this.seq}`
      active.tabs.push({
        id: tabId,
        name: terminal,
        active: true,
        terminals: [{ terminal, pane: `pane_${terminal}`, name: terminal }],
      })
      this.setActiveTab(active, tabId)
      return { ok: true, stdout: JSON.stringify({ space: active.id, tab: tabId, terminal }) }
    }
    if (command === 'terminal.park') {
      const terminal = value('--terminal')
      const found = terminal ? this.findTerminal(terminal) : null
      if (!terminal || !found) return { ok: false, stdout: '', errorCode: 'ENOENT' }
      found.tab.terminals = found.tab.terminals.filter((item) => item.terminal !== terminal)
      if (found.tab.terminals.length === 0) {
        found.space.tabs = found.space.tabs.filter((tab) => tab.id !== found.tab.id)
      }
      if (found.space.tabs.length > 0 && found.space.tabs.every((tab) => !tab.active)) {
        this.setActiveTab(found.space, found.space.tabs[0].id)
      }
      return { ok: true, stdout: JSON.stringify({ parked: terminal }) }
    }
    return { ok: false, stdout: '', errorCode: 'EUNKNOWN' }
  }

  run = vi.fn(async (args: readonly string[]): Promise<HerdrCommandResult> => {
    this.calls.push([...args])
    return this.handle(args)
  })

  commandCalls(name: string): string[][] {
    return this.calls.filter((args) => args[0] === 'do' && args[1] === name)
  }
}
