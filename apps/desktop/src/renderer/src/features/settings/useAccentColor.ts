import { useSyncExternalStore } from 'react'
import { DEFAULT_ACCENT, normalizeAccent } from './palette'

function subscribe(callback: () => void): () => void {
  const observer = new MutationObserver(callback)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-accent-color']
  })
  return () => observer.disconnect()
}

function getSnapshot(): string {
  return normalizeAccent(document.documentElement.dataset.accentColor)
}

export function useAccentColor(): string {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_ACCENT)
}
