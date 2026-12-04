import type { PluginDefinition, TabContext } from '../../api'
import { tabPoint } from '../../api'
import { fileExtension } from '../matchers'

function mountImage(container: HTMLElement, context: TabContext): { dispose(): void } {
  const image = context.document?.image
  if (!image) return { dispose: () => undefined }
  const frame = window.document.createElement('div')
  frame.className = 'flex h-full min-h-0 items-center justify-center overflow-auto bg-canvas p-6'
  const node = window.document.createElement('img')
  node.src = image.dataUrl
  node.alt = context.document?.name ?? ''
  node.style.maxWidth = '100%'
  node.style.maxHeight = '100%'
  node.style.objectFit = 'contain'
  frame.append(node)
  container.append(frame)
  return {
    dispose() {
      frame.remove()
    }
  }
}

const plugin: PluginDefinition = {
  manifest: {
    id: 'odela.builtin.tab-image',
    name: 'Image Tab',
    version: '1.0.0',
    apiVersion: 1,
    main: 'builtin'
  },
  activate(context) {
    context.contribute(tabPoint, {
      id: 'image',
      priority: 20,
      policy: 'multi',
      match: (input) => ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg'].includes(fileExtension(input)),
      async load() {
        return { mount: mountImage }
      }
    })
  }
}

export default plugin
