import { create } from 'zustand'

import { errorMessage } from '../workspace/client'
import type { PairPayload } from '../workspace/pair'
import { clearStoredPair, loadStoredPair, storePair } from '../storage/pair-storage'

interface PairState {
  pair: PairPayload | null
  hydrated: boolean
  error: string | null
  hydrate: () => Promise<void>
  save: (pair: PairPayload) => Promise<void>
  clear: () => Promise<void>
}

export const usePairStore = create<PairState>((set) => ({
  pair: null,
  hydrated: false,
  error: null,
  hydrate: async () => {
    try {
      const pair = await loadStoredPair()
      set({ pair, hydrated: true, error: null })
    } catch (error) {
      set({ hydrated: true, error: errorMessage(error) })
    }
  },
  save: async (pair) => {
    await storePair(pair)
    set({ pair, error: null })
  },
  clear: async () => {
    await clearStoredPair()
    set({ pair: null, error: null })
  },
}))
