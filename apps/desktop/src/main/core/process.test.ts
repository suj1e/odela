import { describe, expect, it } from 'vitest'
import { parseUnixProcesses } from './process'

describe('parseUnixProcesses', () => {
  it('prefers exact executable paths over basename matches', () => {
    const output = [
      '  100 /Applications/odela.app/Contents/Resources/bin/odela-core',
      '  101 /tmp/.mount_odela-old/resources/bin/odela-core',
      '  102 /usr/local/bin/odela-core --dev'
    ].join('\n')
    expect(parseUnixProcesses(output, '/Applications/odela.app/Contents/Resources/bin/odela-core')).toEqual([100])
  })

  it('falls back to the odela-core basename for AppImage mounts', () => {
    const output = ['  201 /tmp/.mount_odela-old/resources/bin/odela-core', '  202 node server.js'].join('\n')
    expect(parseUnixProcesses(output, '/tmp/.mount_odela-new/resources/bin/odela-core')).toEqual([201])
  })

  it('ignores unrelated processes', () => {
    expect(parseUnixProcesses('  301 /usr/bin/other', '/opt/odela/bin/odela-core')).toEqual([])
  })
})
