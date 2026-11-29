import type { FileEntry } from '@shared/files'

export function filesFor(path: string): FileEntry[] {
  if (!path) {
    return [
      { name: 'src', path: 'src', type: 'directory' },
      { name: 'tests', path: 'tests', type: 'directory' },
      { name: 'icon.png', path: 'icon.png', type: 'file' },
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

export function searchFiles(query: string): FileEntry[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const entries: FileEntry[] = [
    { name: 'src', path: 'src', type: 'directory' },
    { name: 'payments', path: 'src/payments', type: 'directory' },
    { name: 'index.ts', path: 'src/index.ts', type: 'file' },
    { name: 'charge.ts', path: 'src/payments/charge.ts', type: 'file' },
    { name: 'refund.ts', path: 'src/payments/refund.ts', type: 'file' },
    { name: 'icon.png', path: 'icon.png', type: 'file' },
    { name: 'README.md', path: 'README.md', type: 'file' }
  ]
  return entries.filter((entry) => entry.path.toLowerCase().includes(needle))
}

const PREVIEW_IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAlklEQVR4nO3QMREAIAzAwEqsdgyBjB/I8Hsuc3bvz0YHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gPZOJEkpCsko9AAAAAElFTkSuQmCC'

export function previewImage(path: string): { path: string; mime: string; dataUrl: string } {
  return { path, mime: 'image/png', dataUrl: PREVIEW_IMAGE }
}
