import { useSyncExternalStore } from 'react'
import type { AppState } from './app-reducer'
import type { AppStore } from './app-store'

export function useAppStore(store: AppStore): AppState {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}
