import { languages } from '@codemirror/language-data'
import { LanguageDescription } from '@codemirror/language'

/**
 * Resolve a filename to a CodeMirror language description. MDX and PYI are
 * aliases for the official Markdown and Python descriptions, which do not
 * list those extensions themselves.
 */
export function languageFor(path: string): LanguageDescription | null {
  const lower = path.toLowerCase()
  let filename = path
  if (lower.endsWith('.mdx')) filename = `${path.slice(0, -4)}.md`
  else if (lower.endsWith('.pyi')) filename = `${path.slice(0, -4)}.py`

  return LanguageDescription.matchFilename(languages, filename)
}
