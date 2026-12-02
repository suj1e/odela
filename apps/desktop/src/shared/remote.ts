export type RemoteAccessStatus = 'idle' | 'starting' | 'running' | 'error'

export interface RemoteAccessInfo {
  status: RemoteAccessStatus
  /** http://<lan-ip>:<relay-port>/c/<token> */
  relayUrl?: string
  /** Pairing secret. Only exposed for the explicit QR/copy fields. */
  token?: string
  /** http://<lan-ip>:<relay-port>/app.apk when an APK was staged. */
  installUrl?: string
  lanAddress?: string
  relayPort?: number
  apkAvailable: boolean
  protocolVersion: '1.0.0'
  error?: string
}

export interface RemotePairingPayload {
  v: 1
  baseUrl: string
  token: string
  name: 'odela'
  protocolVersion: '1.0.0'
}

export interface RemoteApi {
  getInfo: () => Promise<RemoteAccessInfo>
  start: () => Promise<RemoteAccessInfo>
  stop: () => Promise<RemoteAccessInfo>
  onInfo: (listener: (info: RemoteAccessInfo) => void) => () => void
}

export const REMOTE_IPC = {
  getInfo: 'remote:get-info',
  start: 'remote:start',
  stop: 'remote:stop',
  info: 'remote:info'
} as const

/**
 * The QR payload is agreed with the mobile app; keep the key order and the
 * literal values stable so the mobile pair parser sees exactly this shape.
 */
export function remotePairingPayload(info: RemoteAccessInfo): RemotePairingPayload | null {
  if (!info.relayUrl || !info.token) return null
  return {
    v: 1,
    baseUrl: info.relayUrl,
    token: info.token,
    name: 'odela',
    protocolVersion: '1.0.0'
  }
}
