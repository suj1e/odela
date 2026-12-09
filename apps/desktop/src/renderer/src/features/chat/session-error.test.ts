import { describe, expect, it } from 'vitest'
import { cleanSessionError } from './session-error'

describe('cleanSessionError', () => {
  it('drops the Electron IPC wrapper and error class', () => {
    expect(
      cleanSessionError(
        "Error invoking remote method 'core:open-session': CoreRequestError: harness executable unavailable: pi not found in PATH"
      )
    ).toBe('harness executable unavailable: pi not found in PATH')
  })

  it('keeps messages that never had a wrapper', () => {
    expect(cleanSessionError('core is not connected')).toBe('core is not connected')
    expect(cleanSessionError('the harness failed to start')).toBe('the harness failed to start')
  })
})
