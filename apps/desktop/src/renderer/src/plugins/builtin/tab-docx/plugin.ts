import type { PluginDefinition } from '../../api'
import { tabPoint } from '../../api'
import { fileExtension } from '../matchers'

const plugin: PluginDefinition = {
  manifest: {
    id: 'odela.builtin.tab-docx',
    name: 'DOCX Tab',
    version: '1.0.0',
    apiVersion: 1,
    main: 'builtin'
  },
  activate(context) {
    context.contribute(tabPoint, {
      id: 'docx',
      priority: 20,
      policy: 'multi',
      match: (input) => fileExtension(input) === 'docx' || fileExtension(input) === 'docm',
      async load() {
        return import('./DocxDocumentView').then((module) => ({
          mount: (container, tabContext) => module.mountDocx(container, tabContext)
        }))
      }
    })
  }
}

export default plugin
