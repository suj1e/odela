import type { FileEntry } from '@shared/files'

export function filesFor(path: string): FileEntry[] {
  if (!path) {
    return [
      { name: 'src', path: 'src', type: 'directory' },
      { name: 'tests', path: 'tests', type: 'directory' },
      { name: 'README.md', path: 'README.md', type: 'file' }
    ]
  }
  if (path === 'src') {
    return [
      { name: 'payments', path: 'src/payments', type: 'directory' },
      { name: 'index.ts', path: 'src/index.ts', type: 'file' }
    ]
  }
  return [
    { name: 'charge.ts', path: 'src/payments/charge.ts', type: 'file' },
    { name: 'refund.ts', path: 'src/payments/refund.ts', type: 'file' }
  ]
}
