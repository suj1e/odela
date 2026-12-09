import { delimiter } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mergePathEntries } from './launch-path'

describe('mergePathEntries', () => {
  it('keeps order and drops empty or duplicate entries', () => {
    expect(mergePathEntries([['/shell/bin', '/shared/bin'], ['', '/shared/bin', '/usr/bin']])).toBe(
      ['/shell/bin', '/shared/bin', '/usr/bin'].join(delimiter)
    )
  })

  it('puts the login shell PATH ahead of the inherited one', () => {
    expect(mergePathEntries([['/mise/node/bin'], ['/usr/bin', '/bin']])).toBe(
      ['/mise/node/bin', '/usr/bin', '/bin'].join(delimiter)
    )
  })
})
