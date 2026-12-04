import { useCallback } from 'react'
import { tabPoint, type TabInput } from '@/plugins/api'
import type { PluginHost } from '@/plugins/kernel'
import { fileName } from '@/plugins/builtin/matchers'

export function useOpenFileInTab(
  host: PluginHost,
  openPluginTab: (
    pluginId: string,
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
        .sort((left, right) => (right.priority ?? 0) - (left.priority ?? 0))
        .find((candidate) => candidate.match(input))
      openPluginTab(
        contribution?.id ?? 'fallback',
        input,
        fileName(input),
        contribution?.policy
      )
    },
    [host, openPluginTab]
  )
}
