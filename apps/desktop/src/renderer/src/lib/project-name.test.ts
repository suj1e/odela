import { describe, expect, it } from 'vitest'
import { projectName } from './project-name'

describe('projectName', () => {
  it('returns the last POSIX path segment', () => {
    expect(projectName('/Users/me/Projects/checkout-web')).toBe('checkout-web')
  })

  it('returns the last Windows path segment', () => {
    expect(projectName('D:\\dev\\odela-dev\\odela-website')).toBe('odela-website')
  })

  it('handles trailing separators', () => {
    expect(projectName('C:\\work\\api\\')).toBe('api')
  })
})
