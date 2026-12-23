import { useState, type FormEvent, type KeyboardEvent } from 'react'
import type { Message } from '../types'
import { ArrowUpIcon, CheckIcon } from './Icons'

interface QuestionCardProps {
  message: Message
  botName: string
  onAnswer: (questionId: string, text: string) => void
}

export function QuestionCard({ message, botName, onAnswer }: QuestionCardProps) {
  const [value, setValue] = useState('')
  const answered = !!message.answered

  const submit = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || answered) return
    onAnswer(message.id, trimmed)
    setValue('')
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit(value)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit(value)
    }
  }

  return (
    <div className={`question-card${answered ? ' answered' : ''}`}>
      <div className="question-badge">
        {answered ? (
          <>
            <CheckIcon size={12} />
            <span>已回复</span>
          </>
        ) : (
          <>
            <span className="question-dot" />
            <span>{botName} 需要你拍板</span>
          </>
        )}
      </div>
      <p className="question-text">{message.text}</p>

      {!answered && (
        <>
          {message.options && message.options.length > 0 && (
            <div className="question-options">
              {message.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className="question-option"
                  onClick={() => submit(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
          <form className="question-reply" onSubmit={onSubmit}>
            <input
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={`回复 ${botName}…`}
              aria-label={`回复 ${botName} 的提问`}
              spellCheck={false}
            />
            <button
              type="submit"
              className="question-send"
              disabled={!value.trim()}
              aria-label="发送回复"
            >
              <ArrowUpIcon size={14} />
            </button>
          </form>
        </>
      )}
    </div>
  )
}
