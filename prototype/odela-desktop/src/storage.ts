import { createSeedState, ensureStateShape } from './data'
import type { AppState } from './types'

const STORAGE_KEY = 'odela-desktop-prototype-v1'

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createSeedState()
    const parsed: unknown = JSON.parse(raw)
    const valid = ensureStateShape(parsed)
    if (!valid) return createSeedState()
    return valid
  } catch {
    return createSeedState()
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage unavailable/full: prototype keeps working in memory.
  }
}

export function clearState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
