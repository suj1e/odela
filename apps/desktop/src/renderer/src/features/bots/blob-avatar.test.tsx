import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { avatarShapeIndex, deriveAvatar, resolveAvatar, BlobAvatar } from './blob-avatar'

describe('avatar shape rules (ADR-0028)', () => {
  it('derives stable blob-N from UTF-8 id FNV-1a (contract test vector)', () => {
    expect(deriveAvatar('odela')).toBe('blob-4')
    expect(deriveAvatar('default')).toBe('blob-2')
    expect(deriveAvatar('b_0123456789ab')).toBe('blob-3')
  })

  it('prefers explicit avatar and falls back to derived for legacy data', () => {
    expect(resolveAvatar('blob-1', 'odela')).toBe('blob-1')
    expect(resolveAvatar(undefined, 'odela')).toBe('blob-4')
    expect(resolveAvatar('unknown', 'odela')).toBe('blob-4')
    expect(avatarShapeIndex('blob-1', 'odela')).toBe(1)
    expect(avatarShapeIndex(undefined, 'odela')).toBe(4)
  })

  it('renders shape by avatar field with aria-hidden product art', () => {
    const { container } = render(<BlobAvatar color="#3ecf9a" avatar="blob-0" seed="odela" />)
    const root = container.querySelector('[data-blob-avatar]')
    expect(root).toHaveAttribute('aria-hidden', 'true')
    expect(root?.querySelector('path')?.getAttribute('d')).toContain('M51 4c10 1')
  })
})
