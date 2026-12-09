import { useCallback, useEffect, useState } from 'react'
import type { InboxNotification } from '@shared/notifications'

const STORAGE_KEY = 'odela.inbox.notifications'
const MAX_ITEMS = 100

export interface InboxItem extends InboxNotification {
  read: boolean
}

function load(): InboxItem[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(value)) return []
    return value
      .filter(
        (item): item is InboxItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as InboxItem).id === 'string' &&
          typeof (item as InboxItem).sessionId === 'string' &&
          typeof (item as InboxItem).title === 'string' &&
          typeof (item as InboxItem).createdAt === 'string'
      )
      .map((item) => ({ ...item, read: item.read === true }))
      .slice(0, MAX_ITEMS)
  } catch {
    return []
  }
}

export function useInboxNotifications(): {
  items: InboxItem[]
  unread: number
  markRead: (id: string) => void
  markAllRead: () => void
  markSessionRead: (sessionId: string) => void
  clearAll: () => void
} {
  const [items, setItems] = useState<InboxItem[]>(load)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Notifications are an enhancement; persistence must not break the app.
    }
  }, [items])

  useEffect(() => {
    const offInbox = window.odela.app.onInboxNotification((item) => {
      setItems((current) => {
        if (current.some((entry) => entry.id === item.id)) return current
        return [{ ...item, read: false }, ...current].slice(0, MAX_ITEMS)
      })
    })
    const offClick = window.odela.app.onNotificationClick(({ sessionId }) => {
      setItems((current) =>
        current.map((item) =>
          item.sessionId === sessionId && !item.read ? { ...item, read: true } : item
        )
      )
    })
    return () => {
      offInbox()
      offClick()
    }
  }, [])

  const markRead = useCallback((id: string): void => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, read: true } : item))
    )
  }, [])

  const markAllRead = useCallback((): void => {
    setItems((current) =>
      current.some((item) => !item.read)
        ? current.map((item) => (item.read ? item : { ...item, read: true }))
        : current
    )
  }, [])

  const clearAll = useCallback((): void => setItems([]), [])

  const markSessionRead = useCallback((sessionId: string): void => {
    setItems((current) =>
      current.map((item) =>
        item.sessionId === sessionId && !item.read ? { ...item, read: true } : item
      )
    )
  }, [])

  return {
    items,
    unread: items.reduce((count, item) => count + (item.read ? 0 : 1), 0),
    markRead,
    markAllRead,
    markSessionRead,
    clearAll
  }
}
