import type { OdelaBridge } from '@shared/bridge'

declare global {
  interface Window {
    odela?: OdelaBridge
  }
}

export {}
