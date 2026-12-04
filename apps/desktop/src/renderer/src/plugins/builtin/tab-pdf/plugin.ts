import type { PluginDefinition } from '../../api'
import { tabPoint } from '../../api'
import { fileExtension } from '../matchers'

const plugin: PluginDefinition = {
  manifest: {
    id: 'odela.builtin.tab-pdf',
    name: 'PDF Tab',
    version: '1.0.0',
    apiVersion: 1,
    main: 'builtin'
  },
  activate(context) {
    context.contribute(tabPoint, {
      id: 'pdf',
      priority: 20,
      policy: 'multi',
      match: (input) => fileExtension(input) === 'pdf',
      async load() {
        return import('./PdfDocumentView').then((module) => ({
          mount: (container, tabContext) => module.mountPdf(container, tabContext)
        }))
      }
    })
  }
}

export default plugin
