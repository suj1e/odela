import { Notification, type BrowserWindow } from 'electron'
import type { CoreEventFrame } from './core/client'
import type { SessionSummary } from '../shared/ipc'
import type { NotificationPreferences } from '../shared/notifications'
import { mainT } from './i18n'

interface UiRequestEvent {
  id: string
  kind?: 'approval' | 'question'
  method?: string
  title: string
  message?: string
}

export class NotificationService {
  #preferences: NotificationPreferences = { turnAlerts: true, approvalAlerts: true }
  #titles = new Map<string, string>()
  #lastCompletion = new Map<string, string>()
  #approvals = new Set<string>()

  constructor(
    private readonly getWindow: () => BrowserWindow | null,
    private readonly onClick: (sessionId: string) => void
  ) {}

  setPreferences(preferences: NotificationPreferences): void {
    this.#preferences = {
      turnAlerts: preferences.turnAlerts,
      approvalAlerts: preferences.approvalAlerts
    }
  }

  setSessions(sessions: SessionSummary[]): void {
    for (const session of sessions) this.#titles.set(session.id, session.title ?? '')
  }

  handleEvent(event: CoreEventFrame): void {
    if (event.type === 'ui.resolved') {
      this.#approvals.delete(String(event.requestId))
      return
    }

    if (event.type === 'session.updated') {
      const title = typeof event.title === 'string' ? event.title : undefined
      if (title) this.#titles.set(event.sessionId, title)
      if (event.status === 'done' && this.#preferences.turnAlerts) {
        const key = String(event.completionSeq ?? event.seq)
        if (this.#lastCompletion.get(event.sessionId) === key) return
        this.#lastCompletion.set(event.sessionId, key)
        this.#show(
          event.sessionId,
          mainT('notification.done.title'),
          mainT('notification.done.body', { session: this.#sessionTitle(event.sessionId) })
        )
      }
      return
    }

    if (event.type !== 'ui.requested' || !this.#preferences.approvalAlerts) return
    const request = event.request as UiRequestEvent | undefined
    if (!request) return
    const approval = request.kind === 'approval' || (request.kind === undefined && request.method === 'confirm')
    if (!approval) return
    if (this.#approvals.has(request.id)) return
    this.#approvals.add(request.id)
    this.#show(
      event.sessionId,
      mainT('notification.approval.title'),
      mainT('notification.approval.body', {
        session: this.#sessionTitle(event.sessionId),
        request: request.title
      })
    )
  }

  #sessionTitle(sessionId: string): string {
    return this.#titles.get(sessionId)?.trim() || mainT('notification.unknownSession')
  }

  #show(sessionId: string, title: string, body: string): void {
    const window = this.getWindow()
    if (window?.isFocused()) return
    if (!Notification.isSupported()) return
    const notification = new Notification({ title, body })
    notification.on('click', () => {
      const current = this.getWindow()
      if (!current) return
      if (current.isMinimized()) current.restore()
      current.show()
      current.focus()
      this.onClick(sessionId)
    })
    notification.show()
  }
}
