import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowUpIcon, PlusIcon } from './Icons'

interface ComposerProps {
  botName: string
  onSend: (text: string) => void
  onAttach: () => void
}

export function Composer({ botName, onSend, onAttach }: ComposerProps) {
  const [value, setValue] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const hasText = value.trim().length > 0

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`
  }, [value])

  const send = () => {
    const text = value.trim()
    if (!text) return
    onSend(text)
    setValue('')
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }

  return (
    <div className="composer-wrap">
      <div className="composer">
        <button
          type="button"
          className="composer-plus"
          onClick={onAttach}
          title="添加附件（演示）"
          aria-label="添加附件"
        >
          <PlusIcon size={18} />
        </button>
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={`Message ${botName}`}
          aria-label={`给 ${botName} 发消息`}
          spellCheck={false}
        />
        {hasText && (
          <button
            type="button"
            className="composer-send"
            onClick={send}
            disabled={!hasText}
            title="发送（Enter）"
            aria-label="发送消息"
          >
            <ArrowUpIcon size={17} />
          </button>
        )}
      </div>
      <p className="composer-hint">Enter 发送 · Shift+Enter 换行</p>
    </div>
  )
}
