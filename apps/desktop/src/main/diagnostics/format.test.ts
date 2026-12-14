import { describe, expect, it } from 'vitest'
import {
  RENDERER_RELOAD_WINDOW_MS,
  errorDetails,
  shouldReloadRenderer,
  urlOrigin
} from './format'

describe('diagnostics format', () => {
  it('keeps error name, message and stack', () => {
    const details = errorDetails(new Error('boom'))
    expect(details.name).toBe('Error')
    expect(details.message).toBe('boom')
    expect(details.stack).toContain('boom')
  })

  it('logs only the url origin so paths and tokens stay out of logs', () => {
    expect(urlOrigin('https://example.test/a/b?token=secret#frag')).toBe('https://example.test')
    expect(urlOrigin('file:///C:/Users/me/project/index.html')).toBe('file://')
    expect(urlOrigin('not a url')).toBe('invalid')
  })

  it('allows two renderer reloads per window and then gives up', () => {
    const now = 1_000_000
    expect(shouldReloadRenderer(now, 0, 0)).toBe(true)
    expect(shouldReloadRenderer(now, now - 1_000, 1)).toBe(true)
    expect(shouldReloadRenderer(now, now - 1_000, 2)).toBe(false)
    expect(shouldReloadRenderer(now, now - RENDERER_RELOAD_WINDOW_MS - 1, 2)).toBe(true)
  })
})
