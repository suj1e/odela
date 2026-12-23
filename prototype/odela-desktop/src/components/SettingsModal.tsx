import { Modal } from './Modal'
import { ResetIcon } from './Icons'

interface SettingsModalProps {
  onClose: () => void
  onRequestReset: () => void
}

export function SettingsModal({ onClose, onRequestReset }: SettingsModalProps) {
  return (
    <Modal title="Settings" onClose={onClose} width={420}>
      <div className="settings-body">
        <section className="settings-section">
          <h3 className="settings-section-title">通用</h3>
          <div className="settings-card">
            <div className="settings-row">
              <div className="settings-row-text">
                <span className="settings-label">默认 Agent</span>
                <span className="settings-desc">每个新 Bot 的默认 agent</span>
              </div>
              <span className="settings-value mono">pi</span>
            </div>
            <div className="settings-row">
              <div className="settings-row-text">
                <span className="settings-label">工作空间路径</span>
                <span className="settings-desc">每个 Bot 的目录位于此路径下</span>
              </div>
              <span className="settings-value mono">~/odela-workspace</span>
            </div>
          </div>
        </section>

        <section className="settings-section">
          <h3 className="settings-section-title">数据</h3>
          <div className="settings-card">
            <div className="settings-row">
              <div className="settings-row-text">
                <span className="settings-label">重置演示数据</span>
                <span className="settings-desc">恢复预置的 Bot 与演示消息，清空你创建的内容</span>
              </div>
              <button
                type="button"
                className="settings-reset-btn"
                onClick={onRequestReset}
              >
                <ResetIcon size={14} />
                <span>重置</span>
              </button>
            </div>
          </div>
        </section>

        <section className="settings-section">
          <h3 className="settings-section-title">关于</h3>
          <div className="settings-card">
            <div className="settings-about">
              <div className="settings-about-title">
                <span>odela</span>
                <span className="settings-version">桌面原型 v0.1.0</span>
              </div>
              <p>
                个人电脑上的常驻 Bot 产品：每个 Bot 有自己的名字、头像和目录，通过对话把事务交给它。
                此原型为纯前端演示，数据仅保存在本地浏览器。
              </p>
            </div>
          </div>
        </section>
      </div>

      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          关闭
        </button>
      </div>
    </Modal>
  )
}
