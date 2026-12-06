import type { PluginDefinition, TabContext } from '../../api'
import { tabPoint } from '../../api'

export const FALLBACK_PLUGIN_ID = 'odela.builtin.tab-fallback'
export const FALLBACK_CONTRIBUTION_ID = 'fallback'

function mountFallback(container: HTMLElement, context: TabContext): { dispose(): void } {
  const frame = window.document.createElement('div')
  frame.className = 'flex h-full min-h-0 items-center justify-center bg-canvas p-8'
  const card = window.document.createElement('div')
  card.className = 'max-w-md rounded-xl border border-border bg-surface p-6 text-sm'
  const title = window.document.createElement('p')
  title.className = 'font-medium text-foreground'
  title.textContent = context.document?.name ?? 'Preview'
  const path = window.document.createElement('p')
  path.className = 'mt-2 break-all text-xs text-muted-foreground'
  path.textContent = context.document?.path ?? ''
  const note = window.document.createElement('p')
  note.className = 'mt-4 text-xs text-muted-foreground'
  note.textContent = 'No installed viewer can preview this file.'
  card.append(title, path, note)
  frame.append(card)
  container.append(frame)
  return { dispose: () => frame.remove() }
}

const plugin: PluginDefinition = {
  manifest: {
    id: FALLBACK_PLUGIN_ID,
    name: 'Fallback Tab',
    version: '1.0.0',
    apiVersion: 1,
    main: 'builtin'
  },
  activate(context) {
    context.contribute(tabPoint, {
      id: FALLBACK_CONTRIBUTION_ID,
      priority: -100,
      policy: 'multi',
      match: () => true,
      async load() {
        return { mount: mountFallback }
      }
    })
  }
}

export default plugin
