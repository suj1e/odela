import type { PluginDefinition } from './api'
import text from './builtin/tab-text/plugin'
import image from './builtin/tab-image/plugin'
import pdf from './builtin/tab-pdf/plugin'
import docx from './builtin/tab-docx/plugin'
import fallback from './builtin/tab-fallback/plugin'

export const BUILTIN_PLUGINS: PluginDefinition[] = [text, image, pdf, docx, fallback]
