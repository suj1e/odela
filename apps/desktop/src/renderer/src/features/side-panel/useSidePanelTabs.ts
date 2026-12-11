import { useCallback, useEffect, useRef, useState } from 'react'
import { TAB_INSTANCE_POLICY } from './tabs'
import type { RightTab, SidePanelTab } from './types'
import type { TabInput } from '@/plugins/api'

const INITIAL_BLANK_TAB: SidePanelTab = { key: 'new-1', kind: 'new' }

interface SidePanelTabsOptions {
  rightOpen: boolean
  setRightOpen: (open: boolean) => void
  hideRightPanel: () => void
}

export function useSidePanelTabs({
  rightOpen,
  setRightOpen,
  hideRightPanel
}: SidePanelTabsOptions): {
  tabs: SidePanelTab[]
  activeTab: string | null
  setTabs: React.Dispatch<React.SetStateAction<SidePanelTab[]>>
  setActiveTab: React.Dispatch<React.SetStateAction<string | null>>
  openTab: (kind: RightTab, options?: { agent?: boolean }) => void
  openPluginTab: (
    pluginId: string,
    contributionId: string,
    input: TabInput,
    title: string,
    policy?: 'single' | 'multi'
  ) => void
  focusOrOpenTab: (kind: RightTab, agent?: boolean) => void
  newTab: () => void
  closeTab: (key: string) => void
  togglePinTab: (key: string) => void
} {
  const [tabs, setTabs] = useState<SidePanelTab[]>(() => [INITIAL_BLANK_TAB])
  const [activeTab, setActiveTab] = useState<string | null>(INITIAL_BLANK_TAB.key)
  const newTabSeq = useRef(2)
  const instanceSeq = useRef<Partial<Record<RightTab, number>>>({})

  const nextInstance = useCallback((kind: RightTab): SidePanelTab => {
    const index = (instanceSeq.current[kind] ?? 0) + 1
    instanceSeq.current[kind] = index
    return { key: `${kind}-${index}`, kind, instance: index }
  }, [])

  useEffect(() => {
    if (tabs.length === 0) {
      if (activeTab !== null) setActiveTab(null)
      if (rightOpen) hideRightPanel()
      return
    }
    if (activeTab && tabs.some((tab) => tab.key === activeTab)) return
    setActiveTab(tabs[0]?.key ?? null)
  }, [activeTab, hideRightPanel, rightOpen, tabs])

  const openTab = useCallback(
    (kind: RightTab, options?: { agent?: boolean }) => {
      if (kind === 'plugin') return
      const multi = TAB_INSTANCE_POLICY[kind] === 'multi'
      if (!multi) {
        const existing = tabs.find((tab) => tab.kind === kind)
        if (existing) {
          setActiveTab(existing.key)
          setRightOpen(true)
          return
        }
      }

      const active = tabs.find((tab) => tab.key === activeTab)
      if (active?.kind === 'new') {
        const next =
          multi
            ? { ...nextInstance(kind), ...(options?.agent ? { agentControlled: true } : {}) }
            : { key: kind, kind, ...(options?.agent ? { agentControlled: true } : {}) }
        setTabs((current) => current.map((tab) => (tab.key === active.key ? next : tab)))
        setActiveTab(next.key)
        setRightOpen(true)
        return
      }

      const next = multi
        ? { ...nextInstance(kind), ...(options?.agent ? { agentControlled: true } : {}) }
        : { key: kind, kind, ...(options?.agent ? { agentControlled: true } : {}) }
      setTabs((current) => [...current, next])
      setActiveTab(next.key)
      setRightOpen(true)
    },
    [activeTab, nextInstance, setRightOpen, tabs]
  )

  const openPluginTab = useCallback(
    (
      pluginId: string,
      contributionId: string,
      input: TabInput,
      title: string,
      policy: 'single' | 'multi' = 'multi'
    ): void => {
      const existing = tabs.find(
        (tab) =>
          tab.kind === 'plugin' &&
          tab.pluginId === pluginId &&
          tab.contributionId === contributionId &&
          (policy === 'single' ||
            (input.type === 'file' &&
              tab.input?.type === 'file' &&
              tab.input.path === input.path))
      )
      if (existing) {
        setActiveTab(existing.key)
        setRightOpen(true)
        return
      }

      const next = {
        ...nextInstance('plugin'),
        pluginId,
        contributionId,
        input,
        title,
        path: input.type === 'file' ? input.path : undefined
      }
      const active = tabs.find((tab) => tab.key === activeTab)
      if (active?.kind === 'new') {
        setTabs((current) => current.map((tab) => (tab.key === active.key ? next : tab)))
      } else {
        setTabs((current) => [...current, next])
      }
      setActiveTab(next.key)
      setRightOpen(true)
    },
    [activeTab, nextInstance, setRightOpen, tabs]
  )

  // Pane events (agent/CLI) focus an existing instance first; only user
  // selection through openTab applies the multi-instance policy.
  const focusOrOpenTab = useCallback(
    (kind: RightTab, agent = false) => {
      const existing = tabs.find((tab) => tab.kind === kind)
      if (existing) {
        setActiveTab(existing.key)
        if (agent && !existing.agentControlled) {
          setTabs((current) =>
            current.map((tab) => (tab.key === existing.key ? { ...tab, agentControlled: true } : tab))
          )
        }
        setRightOpen(true)
        return
      }
      openTab(kind, { agent })
    },
    [openTab, setRightOpen, tabs]
  )

  const newTab = useCallback(() => {
    const key = `new-${newTabSeq.current++}`
    setTabs((current) => [...current, { key, kind: 'new' }])
    setActiveTab(key)
    setRightOpen(true)
  }, [setRightOpen])

  const togglePinTab = useCallback((key: string) => {
    setTabs((current) => {
      const index = current.findIndex((tab) => tab.key === key)
      if (index < 0) return current
      const target = { ...current[index], pinned: !current[index].pinned }
      const next = [...current]
      next[index] = target
      if (!target.pinned) return next
      next.splice(index, 1)
      const pinned = next.filter((tab) => tab.pinned).length
      next.splice(pinned, 0, target)
      return next
    })
  }, [])

  const closeTab = useCallback(
    (key: string) => {
      const index = tabs.findIndex((tab) => tab.key === key)
      if (index < 0) return
      const next = tabs.filter((tab) => tab.key !== key)
      setTabs(next)
      if (activeTab !== key) return
      if (next.length === 0) {
        setActiveTab(null)
        hideRightPanel()
        return
      }
      setActiveTab(next[Math.min(index, next.length - 1)]?.key ?? null)
    },
    [activeTab, hideRightPanel, tabs]
  )

  return {
    tabs,
    activeTab,
    setTabs,
    setActiveTab,
    openTab,
    openPluginTab,
    focusOrOpenTab,
    newTab,
    closeTab,
    togglePinTab
  }
}
