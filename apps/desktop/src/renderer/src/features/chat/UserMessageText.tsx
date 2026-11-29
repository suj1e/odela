import { useMemo, type ReactNode } from 'react'
import katex from 'katex'

const MATH_TOKEN = /(\$\$[\s\S]*?\$\$|\$(?!\$)(?:\\.|[^$\\])+?\$)/g

function renderToken(token: string): { html: string; display: boolean } | null {
  const display = token.startsWith('$$')
  const source = token.slice(display ? 2 : 1, display ? -2 : -1).trim()
  if (!source) return null
  try {
    return {
      display,
      html: katex.renderToString(source, {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
        trust: false
      })
    }
  } catch {
    return null
  }
}

export function UserMessageText({ text }: { text: string }): React.JSX.Element {
  const nodes = useMemo(() => {
    const result: ReactNode[] = []
    let cursor = 0
    let index = 0
    for (const match of text.matchAll(MATH_TOKEN)) {
      const token = match[0]
      const offset = match.index ?? 0
      if (offset > cursor) result.push(text.slice(cursor, offset))
      const rendered = renderToken(token)
      if (!rendered) {
        result.push(token)
      } else if (rendered.display) {
        result.push(
          <span
            key={`math-${index}`}
            className="my-2 block overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />
        )
      } else {
        result.push(
          <span
            key={`math-${index}`}
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />
        )
      }
      cursor = offset + token.length
      index += 1
    }
    if (cursor < text.length) result.push(text.slice(cursor))
    return result
  }, [text])

  return <>{nodes}</>
}
