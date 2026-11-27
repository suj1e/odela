import { useEffect, useState } from 'react'
import { Check, Monitor, RotateCcw, Settings2 } from 'lucide-react'
import type { UpdaterState } from '@shared/updater'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export interface DesktopSettings {
  harness: 'omp' | 'pi'
  reduceMotion: boolean
  compact: boolean
  turnAlerts: boolean
  approvalAlerts: boolean
}

const DEFAULTS: DesktopSettings = {
  harness: 'omp',
  reduceMotion: false,
  compact: false,
  turnAlerts: true,
  approvalAlerts: true
}

const STORAGE_KEY = 'odela.settings'

function loadSettings(): DesktopSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULTS
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<DesktopSettings>) }
  } catch {
    return DEFAULTS
  }
}

export function SettingsDialog({
  open,
  onOpenChange,
  version
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  version: string
}): React.JSX.Element {
  const [settings, setSettings] = useState<DesktopSettings>(loadSettings)
  const [updater, setUpdater] = useState<UpdaterState>({
    status: 'idle',
    version
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  }, [settings])

  useEffect(() => {
    if (!open) return
    let active = true
    void window.odela.updater.getStatus().then((state) => {
      if (active) setUpdater(state)
    })
    const off = window.odela.updater.onStatus((state) => {
      if (active) setUpdater(state)
    })
    return () => {
      active = false
      off()
    }
  }, [open])

  function set<K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]): void {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings2 className="size-4" />
            设置
          </DialogTitle>
          <DialogDescription>本地偏好保存在这台机器上。</DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="general">
          <TabsList>
            <TabsTrigger value="general">常规</TabsTrigger>
            <TabsTrigger value="appearance">外观</TabsTrigger>
            <TabsTrigger value="alerts">提醒</TabsTrigger>
            <TabsTrigger value="updates">更新</TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="grid gap-4 pt-3">
            <Row title="界面语言" description="当前版本默认中文。">
              <Badge variant="secondary">中文</Badge>
            </Row>
            <Separator />
            <Row title="默认 harness" description="新会话默认使用的 agent runtime。">
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant={settings.harness === 'omp' ? 'secondary' : 'outline'}
                  onClick={() => set('harness', 'omp')}
                >
                  OMP
                  {settings.harness === 'omp' ? <Check className="ml-1 size-3.5" /> : null}
                </Button>
                <Button
                  size="sm"
                  variant={settings.harness === 'pi' ? 'secondary' : 'outline'}
                  onClick={() => set('harness', 'pi')}
                >
                  Pi
                  {settings.harness === 'pi' ? <Check className="ml-1 size-3.5" /> : null}
                </Button>
              </div>
            </Row>
            <Separator />
            <Row title="减少动效" description="关闭流光、弹出和过渡动画。">
              <Switch
                checked={settings.reduceMotion}
                onCheckedChange={(value) => set('reduceMotion', value)}
              />
            </Row>
          </TabsContent>

          <TabsContent value="appearance" className="grid gap-4 pt-3">
            <Row title="主题" description="当前使用 odela 深色主题。">
              <Badge variant="secondary" className="gap-1">
                <Monitor className="size-3" />
                Dark
              </Badge>
            </Row>
            <Separator />
            <Row title="紧凑布局" description="减小 session 与文件列表的行高。">
              <Switch
                checked={settings.compact}
                onCheckedChange={(value) => set('compact', value)}
              />
            </Row>
          </TabsContent>

          <TabsContent value="alerts" className="grid gap-4 pt-3">
            <Row title="turn 完成" description="agent 完成一轮时提醒。">
              <Switch
                checked={settings.turnAlerts}
                onCheckedChange={(value) => set('turnAlerts', value)}
              />
            </Row>
            <Separator />
            <Row title="等待审批" description="工具需要确认时提醒。">
              <Switch
                checked={settings.approvalAlerts}
                onCheckedChange={(value) => set('approvalAlerts', value)}
              />
            </Row>
          </TabsContent>

          <TabsContent value="updates" className="grid gap-4 pt-3">
            <Row title="版本" description="当前安装的桌面版本。">
              <Badge variant="outline">{version}</Badge>
            </Row>
            <Separator />
            <Row title="检查更新" description={updaterDescription(updater)}>
              <div className="flex gap-1.5">
                {updater.status === 'available' ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void window.odela.updater.download()}
                  >
                    下载更新
                  </Button>
                ) : null}
                {updater.status === 'downloaded' ? (
                  <Button size="sm" onClick={() => void window.odela.updater.install()}>
                    安装并重启
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={updater.status === 'checking' || updater.status === 'downloading'}
                  onClick={() => void window.odela.updater.check()}
                >
                  {updater.status === 'checking' ? '检查中…' : '检查更新'}
                </Button>
              </div>
            </Row>
          </TabsContent>
        </Tabs>

        <div className="flex justify-between border-t border-border pt-3">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-muted-foreground"
            onClick={() => setSettings(DEFAULTS)}
          >
            <RotateCcw className="size-3.5" />
            恢复默认
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>
            完成
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Row({
  title,
  description,
  children
}: {
  title: string
  description: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-6">
      <div className="grid gap-1">
        <Label>{title}</Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  )
}

function updaterDescription(state: UpdaterState): string {
  switch (state.status) {
    case 'checking':
      return '正在检查更新…'
    case 'available':
      return `发现 ${state.availableVersion ?? '新版本'}，可以下载。`
    case 'not-available':
      return '当前已是最新版本。'
    case 'downloading':
      return `下载中 ${Math.round(state.percent ?? 0)}%。`
    case 'downloaded':
      return '更新已下载，安装会重启应用。'
    case 'error':
      return state.error ?? '更新失败。'
    default:
      return '更新包必须签名；当前 macOS 包未签名。'
  }
}
