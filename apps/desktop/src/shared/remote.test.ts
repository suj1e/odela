import { describe, expect, it } from 'vitest'
import type { RemoteAccessInfo } from './remote'
import { remotePairingPayload } from './remote'

const running: RemoteAccessInfo = {
  status: 'running',
  relayUrl: 'http://192.168.1.5:8787/c/abc',
  token: 'abc',
  installUrl: 'http://192.168.1.5:8787/app.apk',
  lanAddress: '192.168.1.5',
  relayPort: 8787,
  apkAvailable: true,
  protocolVersion: '1.0.0'
}

describe('remotePairingPayload', () => {
  it('serializes exactly the agreed QR payload', () => {
    expect(JSON.stringify(remotePairingPayload(running))).toBe(
      '{"v":1,"baseUrl":"http://192.168.1.5:8787/c/abc","token":"abc","name":"odela","protocolVersion":"1.0.0"}'
    )
  })

  it('has no payload without a running relay', () => {
    expect(remotePairingPayload({ status: 'idle', apkAvailable: false, protocolVersion: '1.0.0' })).toBeNull()
    expect(
      remotePairingPayload({ ...running, relayUrl: undefined })
    ).toBeNull()
    expect(remotePairingPayload({ ...running, token: undefined })).toBeNull()
  })
})
