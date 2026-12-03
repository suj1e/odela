export interface NotificationPreferences {
  turnAlerts: boolean
  approvalAlerts: boolean
}

export interface NotificationClick {
  sessionId: string
}

export const NOTIFICATION_IPC = {
  setPreferences: 'app:set-notification-preferences',
  clicked: 'app:notification-clicked'
} as const
