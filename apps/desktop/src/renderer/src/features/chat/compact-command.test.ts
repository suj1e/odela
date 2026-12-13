import { describe, expect, it } from 'vitest'
import { parseCompactCommand } from './compact-command'

describe('parseCompactCommand', () => {
  it('recognizes the client compact command', () => {
    expect(parseCompactCommand('/compact')).toEqual({})
    expect(parseCompactCommand('  /compact  ')).toEqual({})
  })

  it('passes optional custom instructions through', () => {
    expect(parseCompactCommand('/compact focus on the migration')).toEqual({
      instructions: 'focus on the migration'
    })
  })

  it('does not intercept other prompts', () => {
    expect(parseCompactCommand('/compactx')).toBeNull()
    expect(parseCompactCommand('compact')).toBeNull()
    expect(parseCompactCommand('/compact\nthen continue')).toEqual({ instructions: 'then continue' })
  })
})
