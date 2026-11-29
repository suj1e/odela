import { useCallback, useEffect, useRef, useState } from 'react'
import { usePanelRef } from 'react-resizable-panels'

interface PanelSizes {
  chat: number
  right: number
  sidebar: number
}

export function useRightDockLayout(
  rightOpen: boolean,
  setRightOpen: (open: boolean) => void
): {
  sidebarPanelRef: ReturnType<typeof usePanelRef>
  chatPanelRef: ReturnType<typeof usePanelRef>
  rightPanelRef: ReturnType<typeof usePanelRef>
  rightMaximized: boolean
  toggleRightMaximized: () => void
  hideRightPanel: () => void
} {
  const [rightMaximized, setRightMaximized] = useState(false)
  const sidebarPanelRef = usePanelRef()
  const chatPanelRef = usePanelRef()
  const rightPanelRef = usePanelRef()
  const previousPanelSizes = useRef<PanelSizes | null>(null)
  const pendingSidebarWidth = useRef<number | null>(null)

  const hideRightPanel = useCallback(() => {
    if (rightMaximized) {
      const sizes = previousPanelSizes.current
      if (sizes?.chat) chatPanelRef.current?.resize(sizes.chat)
      if (sizes?.sidebar) pendingSidebarWidth.current = sizes.sidebar
      previousPanelSizes.current = null
      setRightMaximized(false)
    }
    setRightOpen(false)
  }, [rightMaximized, setRightOpen])

  const toggleRightMaximized = useCallback(() => {
    if (!rightOpen) return
    const chat = chatPanelRef.current
    const right = rightPanelRef.current
    if (!chat || !right) return
    if (!rightMaximized) {
      const sidebar = sidebarPanelRef.current?.getSize()
      previousPanelSizes.current = {
        chat: chat.getSize().inPixels,
        right: right.getSize().inPixels,
        sidebar: sidebar?.inPixels ?? 0
      }
      setRightMaximized(true)
    } else {
      setRightMaximized(false)
    }
  }, [rightMaximized, rightOpen])

  useEffect(() => {
    if (rightOpen || pendingSidebarWidth.current === null) return
    const width = pendingSidebarWidth.current
    const frame = requestAnimationFrame(() => {
      sidebarPanelRef.current?.resize(width)
      pendingSidebarWidth.current = null
    })
    return () => cancelAnimationFrame(frame)
  }, [rightOpen])

  useEffect(() => {
    const chat = chatPanelRef.current
    const right = rightPanelRef.current
    if (!chat || !right) return
    if (rightMaximized) {
      const sizes = previousPanelSizes.current
      chat.resize(0)
      if (!sizes) return
      const frame = requestAnimationFrame(() => {
        right.resize('100%')
        sidebarPanelRef.current?.resize(sizes.sidebar)
      })
      return () => cancelAnimationFrame(frame)
    }

    const sizes = previousPanelSizes.current
    if (!sizes) return
    if (sizes.chat) chat.resize(sizes.chat)
    if (sizes.right) right.resize(sizes.right)
    if (sizes.sidebar) sidebarPanelRef.current?.resize(sizes.sidebar)
    previousPanelSizes.current = null
  }, [rightMaximized])

  return {
    sidebarPanelRef,
    chatPanelRef,
    rightPanelRef,
    rightMaximized,
    toggleRightMaximized,
    hideRightPanel
  }
}
