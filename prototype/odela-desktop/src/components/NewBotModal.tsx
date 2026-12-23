import { useMemo, useState, type FormEvent } from 'react'
import { PALETTE, randomBotName, randomColor } from '../data'
import { BlobAvatar } from './BlobAvatar'
import { CheckIcon, ShuffleIcon } from './Icons'
import { Modal } from './Modal'

interface NewBotModalProps {
  existingNames: string[]
  existingColors: string[]
  onCancel: () => void
  onCreate: (name: string, color: string) => void
}

export function NewBotModal({ existingNames, existingColors, onCancel, onCreate }: NewBotModalProps) {
  const [name, setName] = useState(() => randomBotName(existingNames))
  const [color, setColor] = useState(() => randomColor(existingColors))
  const [touched, setTouched] = useState(false)

  const previewSeed = useMemo(() => `${name}-${color}`, [name, color])
  const trimmed = name.trim()
  const valid = trimmed.length > 0

  const shuffle = () => {
    setName(randomBotName([...existingNames, trimmed].filter(Boolean)))
    setColor(randomColor([color]))
    setTouched(true)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!valid) return
    onCreate(trimmed, color)
  }

  return (
    <Modal title="新建 Bot" onClose={onCancel} width={420}>
      <form className="new-bot-form" onSubmit={submit}>
        <div className="new-bot-preview">
          <BlobAvatar color={color} seed={previewSeed} size={72} />
          <div className="new-bot-preview-text">
            <span className="new-bot-preview-name">{trimmed || '未命名 Bot'}</span>
            <span className="new-bot-preview-hint">目录 ~/odela-workspace/{trimmed || '<名字>'}</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="new-bot-name">名字</label>
          <div className="name-row">
            <input
              id="new-bot-name"
              className={`text-input${touched && !valid ? ' invalid' : ''}`}
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setTouched(true)
              }}
              placeholder="给 Bot 起个名字"
              autoFocus
              maxLength={32}
              spellCheck={false}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" className="shuffle-btn" onClick={shuffle} title="随机换一个名字和头像">
              <ShuffleIcon size={15} />
              <span>换一个</span>
            </button>
          </div>
          {touched && !valid && <p className="field-error">名字不能为空</p>}
        </div>

        <div className="field">
          <label>头像颜色</label>
          <div className="swatch-row">
            {PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                className={`swatch${c === color ? ' selected' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`选择颜色 ${c}`}
                aria-pressed={c === color}
              >
                {c === color && <CheckIcon size={14} />}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="btn btn-primary" disabled={!valid}>
            创建 Bot
          </button>
        </div>
      </form>
    </Modal>
  )
}
