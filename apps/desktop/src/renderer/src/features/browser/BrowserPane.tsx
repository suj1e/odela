import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Globe2, Plus, RotateCw, X } from 'lucide-react'
import type { BrowserTab } from '@shared/browser'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function BrowserPane({ active }: { active: boolean }): React.JSX.Element {
  const [tabs, setTabs] = useState<BrowserTab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [address, setAddress] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const created = useRef(false)

  useEffect(() => {
    if (created.current) return
    created.current = true

    void window.odela.browser.create().then((next) => {
      setTabs(next)
      const active = next.find((tab) => tab.active)
      setActiveId(active?.id ?? next[0]?.id ?? null)
      setAddress(active?.url ?? '')
    })

    return window.odela.browser.onUpdated((next) => {
      setTabs(next)
      const active = next.find((tab) => tab.active)
      if (active) {
        setActiveId(active.id)
        setAddress(active.url)
      }
    })
  }, [])

  useEffect(() => {
    const element = contentRef.current
    if (!element) return

    const update = (): void => {
      const rect = element.getBoundingClientRect()
      void window.odela.browser.setBounds({
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      })
    }

    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    update()
    void window.odela.browser.setVisible(active)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      void window.odela.browser.setVisible(false)
    }
  }, [activeId, active])

  const activeTab = tabs.find((tab) => tab.id === activeId) ?? null

  function navigate(): void {
    const value = address.trim()
    if (!value) return
    const url = /^[a-z]+:\/\//i.test(value) ? value : `https://${value}`
    if (activeTab) {
      void window.odela.browser.navigate(activeTab.id, url).then(() => {
        setAddress(url)
      })
    } else {
      void window.odela.browser.create(url).then(setTabs)
    }
  }

  function newTab(): void {
    void window.odela.browser.create().then(setTabs)
  }

  function closeTab(id: string): void {
    void window.odela.browser.close(id).then(setTabs)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border px-2">
        <Button variant="ghost" size="icon-sm" aria-label="后退" onClick={() => activeTab && void window.odela.browser.back(activeTab.id)}>
          <ArrowLeft className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="前进" onClick={() => activeTab && void window.odela.browser.forward(activeTab.id)}>
          <ArrowRight className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="刷新" onClick={() => activeTab && void window.odela.browser.reload(activeTab.id)}>
          <RotateCw className="size-3.5" />
        </Button>
        <Input
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') navigate()
          }}
          placeholder="https://"
          className="h-7 flex-1 rounded-md px-2 text-xs"
        />
        <Button variant="ghost" size="icon-sm" aria-label="新标签" onClick={newTab}>
          <Plus className="size-3.5" />
        </Button>
      </div>

      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border px-2">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className="group flex h-6 max-w-40 min-w-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground data-[active=true]:bg-muted data-[active=true]:text-foreground"
            data-active={tab.id === activeId}
          >
            <Globe2 className="size-3 shrink-0" />
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-left"
              onClick={() => void window.odela.browser.select(tab.id).then(setTabs)}
            >
              {tab.title || tab.url || 'New tab'}
            </button>
            <button
              type="button"
              className="opacity-0 group-hover:opacity-100"
              aria-label="关闭标签"
              onClick={() => closeTab(tab.id)}
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
      </div>

      <div ref={contentRef} className="relative min-h-0 flex-1 bg-background" />
    </div>
  )
}
