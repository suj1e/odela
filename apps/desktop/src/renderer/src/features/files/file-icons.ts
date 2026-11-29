import { addCollection } from '@iconify/react'

type VscodeIconsApi = typeof import('vscode-icons-js')

let loading: Promise<VscodeIconsApi> | null = null

/** Loads the icon metadata only when the file tree is first mounted. */
export function loadFileIcons(): Promise<VscodeIconsApi> {
  loading ??= Promise.all([
    import('vscode-icons-js'),
    import('@iconify-json/vscode-icons/icons.json')
  ]).then(([api, data]) => {
    addCollection(data.default)
    return api
  })
  return loading
}

export function iconName(file: string): string {
  return `vscode-icons:${file.replace(/\.svg$/, '').replace(/_/g, '-')}`
}

export type { VscodeIconsApi }
