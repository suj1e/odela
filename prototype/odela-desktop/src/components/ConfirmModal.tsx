import type { ReactNode } from 'react'
import { Modal } from './Modal'

interface ConfirmModalProps {
  title: string
  body: ReactNode
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
  danger?: boolean
}

export function ConfirmModal({
  title,
  body,
  confirmLabel,
  onCancel,
  onConfirm,
  danger = false,
}: ConfirmModalProps) {
  return (
    <Modal title={title} onClose={onCancel} width={380}>
      <div className="confirm-body">{body}</div>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          取消
        </button>
        <button
          type="button"
          className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
