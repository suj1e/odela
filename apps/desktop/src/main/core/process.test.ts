import { describe, expect, it } from 'vitest'
import { parseUnixProcesses } from './process'

describe('parseUnixProcesses', () => {
  it('prefers exact executable paths over basename matches', () => {
    const output = [
      '  100 /Applications/odela.app/Contents/Resources/bin/cored',
      '  101 /tmp/.mount_odela-old/resources/bin/cored',
      '  102 /usr/local/bin/cored --dev'
    ].join('\n')
    expect(parseUnixProcesses(output, '/Applications/odela.app/Contents/Resources/bin/cored')).toEqual([100])
  })

  it('falls back to the cored basename for AppImage mounts', () => {
    const output = ['  201 /tmp/.mount_odela-old/resources/bin/cored', '  202 node server.js'].join('\n')
    expect(parseUnixProcesses(output, '/tmp/.mount_odela-new/resources/bin/cored')).toEqual([201])
  })

  it('ignores unrelated processes', () => {
    expect(parseUnixProcesses('  301 /usr/bin/other', '/opt/odela/bin/cored')).toEqual([])
  })
})
