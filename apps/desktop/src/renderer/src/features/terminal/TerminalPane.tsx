import { useEffect, useState } from 'react'
import { Plus, TerminalSquare, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TerminalTab } from './TerminalTab'

interface Tab {
  key: string
  title: string
}

let nextTab = 1

function newTab(): Tab {
  const tab = { key: crypto.randomUUID(), title: `Terminal ${nextTab}` }
  nextTab += 1
  return tab
}

export function TerminalPane({
  root,
  active
}: {
  root: string
  active: boolean
}): React.JSX.Element {
  const [tabs, setTabs] = useState<Tab[]>(() => [newTab()])
  const [activeKey, setActiveKey] = useState(() => tabs[0]?.key ?? '')

  useEffect(() => {
    const first = newTab()
    setTabs([first])
    setActiveKey(first.key)
  }, [root])

  function add(): void {
    const tab = newTab()
    setTabs((current) => [...current, tab])
    setActiveKey(tab.key)
  }

  function close(key: string): void {
    setTabs((current) => {
      const next = current.filter((tab) => tab.key !== key)
      if (next.length === 0) {
        const fallback = newTab()
        setActiveKey(fallback.key)
        return [fallback]
      }
      if (activeKey === key) setActiveKey(next.at(-1)?.key ?? '')
      return next
    })
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border px-2">
        {tabs.map((tab) => (
          <div
            key={tab.key}
            className="group flex h-6 max-w-40 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground data-[active=true]:bg-muted data-[active=true]:text-foreground"
            data-active={tab.key === activeKey}
          >
            <TerminalSquare className="size-3 shrink-0" />
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-left"
              onClick={() => setActiveKey(tab.key)}
            >
              {tab.title}
            </button>
            <button
              type="button"
              className="opacity-0 group-hover:opacity-100"
              aria-label="关闭终端"
              onClick={() => close(tab.key)}
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
        <Button variant="ghost" size="icon-sm" aria-label="新建终端" onClick={add}>
          <Plus className="size-3.5" />
        </Button>
      </div>

      <div className="relative min-h-0 flex-1">
        {tabs.map((tab) => (
          <div
            key={tab.key}
            className={tab.key === activeKey ? 'h-full' : 'hidden'}
            aria-hidden={tab.key !== activeKey}
          >
            <TerminalTab root={root} active={active && tab.key === activeKey} />
          </div>
        ))}
      </div>
    </div>
  )
}
