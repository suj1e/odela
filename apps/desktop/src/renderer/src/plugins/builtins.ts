import type { PluginDefinition } from './api'
import text from './builtin/tab-text/plugin'
import image from './builtin/tab-image/plugin'
import pdf from './builtin/tab-pdf/plugin'
import docx from './builtin/tab-docx/plugin'
import fallback from './builtin/tab-fallback/plugin'

export const BUILTIN_PLUGINS: PluginDefinition[] = [text, image, pdf, docx, fallback]

const BUILTIN_META: Record<string, { formats: string; description: string; category: string }> = {
  'odela.builtin.tab-text': {
    formats: 'txt · md · code',
    description: 'Read and edit text files',
    category: 'Built-in viewers'
  },
  'odela.builtin.tab-image': {
    formats: 'png · jpg · svg',
    description: 'Preview image files',
    category: 'Built-in viewers'
  },
  'odela.builtin.tab-pdf': {
    formats: 'pdf',
    description: 'Read PDF files',
    category: 'Built-in viewers'
  },
  'odela.builtin.tab-docx': {
    formats: 'docx',
    description: 'Read Word documents',
    category: 'Built-in viewers'
  },
  'odela.builtin.tab-fallback': {
    formats: 'other files',
    description: 'Handle unknown file types',
    category: 'Built-in viewers'
  }
}

export const BUILTIN_PLUGIN_SUMMARIES = BUILTIN_PLUGINS.map((plugin) => {
  const meta = BUILTIN_META[plugin.manifest.id]
  return {
    id: plugin.manifest.id,
    name: plugin.manifest.name,
    formats: meta?.formats ?? '',
    description: meta?.description ?? '',
    category: meta?.category ?? 'Built-in viewers'
  }
})
