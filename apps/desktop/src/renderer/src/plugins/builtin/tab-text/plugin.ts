import type { PluginDefinition } from '../../api'
import { tabPoint } from '../../api'
import { isTextFile } from '../matchers'

const plugin: PluginDefinition = {
  manifest: {
    id: 'odela.builtin.tab-text',
    name: 'Text Tab',
    version: '1.0.0',
    apiVersion: 1,
    main: 'builtin'
  },
  activate(context) {
    context.contribute(tabPoint, {
      id: 'text',
      priority: 10,
      policy: 'multi',
      match: isTextFile,
      async load() {
        return import('./TextDocumentView').then((module) => ({
          mount: (container, tabContext) => module.mountTextDocument(container, tabContext)
        }))
      }
    })
  }
}

export default plugin
