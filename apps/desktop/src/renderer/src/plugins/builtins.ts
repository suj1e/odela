import type { PluginDefinition } from './api'
import text from './builtin/tab-text/plugin'
import image from './builtin/tab-image/plugin'
import pdf from './builtin/tab-pdf/plugin'
import docx from './builtin/tab-docx/plugin'
import fallback from './builtin/tab-fallback/plugin'

export const BUILTIN_PLUGINS: PluginDefinition[] = [text, image, pdf, docx, fallback]

const BUILTIN_FORMATS: Record<string, string> = {
  'odela.builtin.tab-text': 'txt · md · code',
  'odela.builtin.tab-image': 'png · jpg · svg',
  'odela.builtin.tab-pdf': 'pdf',
  'odela.builtin.tab-docx': 'docx',
  'odela.builtin.tab-fallback': 'other files'
}

export const BUILTIN_PLUGIN_SUMMARIES = BUILTIN_PLUGINS.map((plugin) => ({
  id: plugin.manifest.id,
  name: plugin.manifest.name,
  formats: BUILTIN_FORMATS[plugin.manifest.id] ?? ''
}))
