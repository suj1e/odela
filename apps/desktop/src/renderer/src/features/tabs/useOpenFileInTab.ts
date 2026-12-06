import { useCallback } from 'react'
import { tabPoint, type TabInput } from '@/plugins/api'
import type { PluginHost } from '@/plugins/kernel'
import { fileName } from '@/plugins/builtin/matchers'
import {
  FALLBACK_CONTRIBUTION_ID,
  FALLBACK_PLUGIN_ID
} from '@/plugins/builtin/tab-fallback/plugin'

export function useOpenFileInTab(
  host: PluginHost,
  openPluginTab: (
    pluginId: string,
    contributionId: string,
    input: TabInput,
    title: string,
    policy?: 'single' | 'multi'
  ) => void
): (path: string) => void {
  return useCallback(
    (path: string): void => {
      const input: TabInput = { type: 'file', path }
      const contribution = host
        .contributions(tabPoint)
        .sort((left, right) => (right.value.priority ?? 0) - (left.value.priority ?? 0))
        .find((candidate) => candidate.value.match(input))
      openPluginTab(
        contribution?.pluginId ?? FALLBACK_PLUGIN_ID,
        contribution?.value.id ?? FALLBACK_CONTRIBUTION_ID,
        input,
        fileName(input),
        contribution?.value.policy
      )
    },
    [host, openPluginTab]
  )
}
