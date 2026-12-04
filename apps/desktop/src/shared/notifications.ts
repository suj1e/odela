export interface NotificationPreferences {
  turnAlerts: boolean
  approvalAlerts: boolean
}

export interface NotificationClick {
  sessionId: string
}

export type InboxNotificationKind = 'done' | 'approval'

export interface InboxNotification {
  id: string
  kind: InboxNotificationKind
  sessionId: string
  sessionTitle: string
  title: string
  body: string
  createdAt: string
}

export const NOTIFICATION_IPC = {
  setPreferences: 'app:set-notification-preferences',
  clicked: 'app:notification-clicked',
  inbox: 'app:notification-inbox'
} as const
