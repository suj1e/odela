import { useEffect, useRef } from 'react'
import renderMathInElement from 'katex/contrib/auto-render'

const MATH_DELIMITERS = [
  { left: '$$', right: '$$', display: true },
  { left: '$', right: '$', display: false }
] as const

export function UserMessageText({ text }: { text: string }): React.JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.textContent = text
    renderMathInElement(element, {
      delimiters: [...MATH_DELIMITERS],
      throwOnError: false,
      strict: 'ignore',
      trust: false
    })
  }, [text])

  return <span ref={ref} />
}
