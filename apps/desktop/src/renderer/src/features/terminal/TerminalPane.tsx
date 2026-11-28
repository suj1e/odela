import { useEffect, useState } from 'react'
import { Plus, TerminalSquare, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
  active,
  onTitleChange
}: {
  root: string
  active: boolean
  onTitleChange?: (title: string) => void
}): React.JSX.Element {
  const [tabs, setTabs] = useState<Tab[]>(() => [newTab()])
  const [activeKey, setActiveKey] = useState(() => tabs[0]?.key ?? '')

  useEffect(() => {
    const first = newTab()
    setTabs([first])
    setActiveKey(first.key)
  }, [root])

  useEffect(() => {
    const title = tabs.find((tab) => tab.key === activeKey)?.title ?? 'Terminal'
    onTitleChange?.(title)
  }, [activeKey, onTitleChange, tabs])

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
      <Tabs
        value={activeKey}
        onValueChange={setActiveKey}
        className="contents"
      >
        <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border px-2">
          <TabsList className="h-full min-w-0 flex-1 justify-start gap-1 overflow-x-auto rounded-none bg-transparent p-0 [scrollbar-width:none]">
            {tabs.map((tab) => (
              <div
                key={tab.key}
                className="group flex h-6 max-w-40 shrink-0 items-center rounded-md px-2 text-xs text-muted-foreground data-[active=true]:bg-muted data-[active=true]:text-foreground"
                data-active={tab.key === activeKey}
              >
                <TabsTrigger
                  value={tab.key}
                  className="h-full min-w-0 flex-none gap-1 rounded-md border-0 bg-transparent px-0 text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
                >
                  <TerminalSquare className="shrink-0" />
                  <span className="truncate">{tab.title}</span>
                </TabsTrigger>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="ml-0.5 size-5 rounded-sm opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label={`关闭 ${tab.title}`}
                  onClick={() => close(tab.key)}
                >
                  <X />
                </Button>
              </div>
            ))}
          </TabsList>
          <Button variant="ghost" size="icon-sm" aria-label="新建终端" onClick={add}>
            <Plus />
          </Button>
        </div>
      </Tabs>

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
