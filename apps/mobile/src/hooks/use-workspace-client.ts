import { useMemo } from 'react'

import { usePairStore } from '../store/pair-store'
import { WorkspaceClient } from '../workspace/client'

/** The one HTTP client for the current pairing. */
export const useWorkspaceClient = (): WorkspaceClient | null => {
  const pair = usePairStore((state) => state.pair)
  return useMemo(() => (pair ? new WorkspaceClient(pair) : null), [pair])
}
