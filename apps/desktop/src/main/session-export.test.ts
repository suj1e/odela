import { describe, expect, it } from 'vitest'
import { sessionExportFilename } from './session-export'

describe('sessionExportFilename', () => {
  it('sanitizes the session title into an html filename', () => {
    expect(sessionExportFilename('Refund ledger migration')).toBe(
      'Refund ledger migration.html'
    )
    expect(sessionExportFilename('../../etc/passwd')).toBe('passwd.html')
    expect(sessionExportFilename('Note: a?b*c')).toBe('Note- a-b-c.html')
  })

  it('never doubles the extension and always falls back', () => {
    expect(sessionExportFilename('report.html')).toBe('report.html')
    expect(sessionExportFilename('')).toBe('session.html')
    expect(sessionExportFilename(undefined)).toBe('session.html')
  })
})
