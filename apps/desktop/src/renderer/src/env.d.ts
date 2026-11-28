export {}

import type { OmpApi } from '../../shared/ipc'

declare global {
  interface Window {
    odela: OmpApi
  }
}
