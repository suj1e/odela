import { describe, expect, it } from 'vitest'
import { resolveDaemonEndpoint } from './daemon-endpoint'

describe('resolveDaemonEndpoint follows contracts/README.md', () => {
  it('prefers ODELA_SOCKET override', () => {
    expect(
      resolveDaemonEndpoint({ ODELA_SOCKET: '/tmp/custom.sock', ODELA_HOME: '/x' }, 'linux', '/home/me'),
    ).toBe('/tmp/custom.sock')
  })

  it('uses ODELA_HOME + odela.sock on Unix (ignores XDG_RUNTIME_DIR)', () => {
    expect(
      resolveDaemonEndpoint(
        { ODELA_HOME: '/var/odela', XDG_RUNTIME_DIR: '/run/user/1000' },
        'linux',
        '/home/me',
      ),
    ).toBe('/var/odela/odela.sock')
    expect(resolveDaemonEndpoint({}, 'darwin', '/home/me')).toBe('/home/me/.odela/odela.sock')
  })

  it('uses the Windows named pipe default', () => {
    expect(resolveDaemonEndpoint({ ODELA_HOME: '/ignored' }, 'win32', '/home/me')).toBe(
      '\\\\.\\pipe\\odela',
    )
  })
})

