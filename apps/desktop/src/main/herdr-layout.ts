import type { Bot } from '@shared/protocol'

export interface HerdrTerminalLocation {
  spaceId: string
  tabId: string
  terminal: string
  pane: string | null
  hasPane: boolean
}

export interface HerdrTerminalInfo {
  terminal: string
  pane: string | null
  name: string | null
}

export interface HerdrSpaceInfo {
  id: string
  name: string
  folder: string
  active: boolean
  tabs: Array<{ id: string; name: string; active: boolean; terminals: HerdrTerminalInfo[] }>
}

export interface HerdrLayoutState {
  spaces: HerdrSpaceInfo[]
  panes: Set<string>
  locations: Map<string, HerdrTerminalLocation>
  activeSpaceId: string | null
  activeTabId: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 解析 `herdr-app ls` 输出：spaces/tabs/terminals、active 显示状态与嵌套 sub_agents pane。 */
export function parseHerdrSpaceLayout(stdout: string): HerdrLayoutState | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return null
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.spaces)) return null
  const spaces: HerdrSpaceInfo[] = []
  const locations = new Map<string, HerdrTerminalLocation>()
  const panes = new Set<string>()

  const visitPanes = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visitPanes(item)
      return
    }
    if (!isRecord(value)) return
    if (
      typeof value.terminal === 'string' &&
      value.terminal.length > 0 &&
      typeof value.pane === 'string' &&
      value.pane.length > 0
    ) {
      panes.add(value.terminal)
    }
    for (const child of Object.values(value)) visitPanes(child)
  }
  visitPanes(parsed.spaces)

  for (const rawSpace of parsed.spaces) {
    if (!isRecord(rawSpace)) continue
    if (typeof rawSpace.id !== 'string' || !rawSpace.id) continue
    const spaceId = rawSpace.id
    const tabs: HerdrSpaceInfo['tabs'] = []
    if (Array.isArray(rawSpace.tabs)) {
      for (const rawTab of rawSpace.tabs) {
        if (!isRecord(rawTab)) continue
        if (typeof rawTab.id !== 'string' || !rawTab.id) continue
        const tabId = rawTab.id
        const tabName = typeof rawTab.name === 'string' ? rawTab.name : ''
        const terminals: HerdrTerminalInfo[] = []
        if (Array.isArray(rawTab.terminals)) {
          for (const rawTerminal of rawTab.terminals) {
            if (!isRecord(rawTerminal)) continue
            if (typeof rawTerminal.terminal !== 'string' || !rawTerminal.terminal) continue
            const pane =
              typeof rawTerminal.pane === 'string' && rawTerminal.pane.length > 0
                ? rawTerminal.pane
                : null
            const name =
              typeof rawTerminal.name === 'string' && rawTerminal.name.trim().length > 0
                ? rawTerminal.name.trim()
                : null
            terminals.push({ terminal: rawTerminal.terminal, pane, name })
            if (pane) {
              locations.set(rawTerminal.terminal, {
                spaceId,
                tabId,
                terminal: rawTerminal.terminal,
                pane,
                hasPane: true,
              })
            }
          }
        }
        tabs.push({ id: tabId, name: tabName, active: rawTab.active === true, terminals })
      }
    }
    spaces.push({
      id: spaceId,
      name: typeof rawSpace.name === 'string' ? rawSpace.name : '',
      folder: typeof rawSpace.folder === 'string' ? rawSpace.folder : '',
      active: rawSpace.active === true,
      tabs,
    })
  }
  const activeSpace = spaces.find((space) => space.active) ?? null
  const activeSpaceId = activeSpace?.id ?? null
  const activeTab = activeSpace?.tabs.find((tab) => tab.active) ?? null
  return { spaces, panes, locations, activeSpaceId, activeTabId: activeTab?.id ?? null }
}

/** 兼容旧调用的 pane 集合解析。 */
export function parseHerdrLayout(stdout: string): Set<string> | null {
  return parseHerdrSpaceLayout(stdout)?.panes ?? null
}

export function normalizeSpaceFolder(value: string): string {
  const normalized = value.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  // Windows 盘符路径大小写不敏感（即使测试/解析运行在 Linux）；POSIX 路径保留大小写
  const windowsPath = process.platform === 'win32' || /^[a-z]:\//i.test(normalized)
  return windowsPath ? normalized.toLowerCase() : normalized
}

/** 按固定名称 + workspaceRoot folder 识别 odela 专用 space。 */
export function findBotsSpace(
  layout: HerdrLayoutState,
  spaceName: string,
  workspaceRoot: string,
): HerdrSpaceInfo | null {
  const expected = normalizeSpaceFolder(workspaceRoot)
  return (
    layout.spaces.find(
      (space) =>
        space.name === spaceName && normalizeSpaceFolder(space.folder) === expected,
    ) ?? null
  )
}

/**
 * 专用 space 中属于当前 Bot 的终端（按 terminal_ref 或终端 name 精确匹配）。
 * 只认有 pane 的顶层终端；不触碰其它名称/终端。
 */
export function findBotsSpaceTerminals(
  space: HerdrSpaceInfo,
  bots: readonly Bot[],
): string[] {
  const refs = new Set<string>()
  const names = new Set<string>()
  for (const bot of bots) {
    if (typeof bot.terminal_ref === 'string' && bot.terminal_ref.trim()) {
      refs.add(bot.terminal_ref.trim())
    }
    if (typeof bot.name === 'string' && bot.name.trim()) names.add(bot.name.trim())
  }
  if (refs.size === 0 && names.size === 0) return []
  const found: string[] = []
  const seen = new Set<string>()
  for (const tab of space.tabs) {
    for (const terminal of tab.terminals) {
      if (!terminal.pane || seen.has(terminal.terminal)) continue
      if (refs.has(terminal.terminal) || (terminal.name !== null && names.has(terminal.name))) {
        seen.add(terminal.terminal)
        found.push(terminal.terminal)
      }
    }
  }
  return found
}

export interface PlacementPlan {
  /** 已在专用 space 中的 desired terminal（跳过 keep；纳入 owned 管理） */
  adopt: string[]
  /** 需要放入专用 space 的 desired terminal（含从非目标 space 迁移） */
  keep: string[]
  /** 其中当前位于非目标 space、需先 park 的 terminal */
  migrate: string[]
  /** owned 但不再 desired 且在 pane 中：park */
  park: string[]
  /** owned 但不再 desired 且已不在 pane 中：移除跟踪 */
  forget: string[]
}

/** 专用 space 幂等放置计划（纯函数）。 */
export function computePlacementPlan(input: {
  desired: readonly string[]
  layout: HerdrLayoutState
  targetSpaceId: string | null
  owned: ReadonlySet<string>
}): PlacementPlan {
  const desiredSet = new Set<string>()
  for (const ref of input.desired) {
    if (typeof ref === 'string' && ref.trim().length > 0) desiredSet.add(ref)
  }
  const adopt: string[] = []
  const keep: string[] = []
  const migrate: string[] = []
  for (const ref of desiredSet) {
    const location = input.layout.locations.get(ref)
    if (input.targetSpaceId && location?.spaceId === input.targetSpaceId && location.hasPane) {
      adopt.push(ref)
      continue
    }
    if (location && input.targetSpaceId && location.spaceId !== input.targetSpaceId && location.hasPane) {
      keep.push(ref)
      migrate.push(ref)
      continue
    }
    // 已有 pane 但无法定位（例如嵌套 sub_agents）：不重复 keep、不接管
    if (input.layout.panes.has(ref)) continue
    keep.push(ref)
  }
  const park: string[] = []
  const forget: string[] = []
  for (const ref of input.owned) {
    if (desiredSet.has(ref)) continue
    if (input.layout.panes.has(ref)) park.push(ref)
    else forget.push(ref)
  }
  return { adopt, keep, migrate, park, forget }
}

export function parseSpaceNewOutput(
  stdout: string,
): { spaceId: string; initialTabId?: string } | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  if (typeof parsed.space !== 'string' || !parsed.space) return null
  const initialTabId =
    typeof parsed.tab === 'string' && parsed.tab.length > 0 ? parsed.tab : undefined
  return { spaceId: parsed.space, ...(initialTabId ? { initialTabId } : {}) }
}

export function desiredTerminalRefs(bots: readonly Bot[]): string[] {
  const refs: string[] = []
  for (const bot of bots) {
    if (typeof bot.terminal_ref === 'string' && bot.terminal_ref.trim()) {
      refs.push(bot.terminal_ref)
    }
  }
  return refs
}
