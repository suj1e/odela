import { useState } from 'react'
import { ArrowRight, Check, Folder, Globe2, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

const ONBOARDED_KEY = 'odela.onboarded'

export function isOnboarded(): boolean {
  return localStorage.getItem(ONBOARDED_KEY) === '1'
}

export function OnboardingDialog({ onDone }: { onDone: () => void }): React.JSX.Element {
  const [step, setStep] = useState(0)

  function finish(): void {
    localStorage.setItem(ONBOARDED_KEY, '1')
    onDone()
  }

  return (
    <Dialog open>
      <DialogContent showCloseButton={false} className="max-w-lg">
        <DialogHeader>
          <Badge variant="secondary" className="mb-2 w-fit gap-1">
            <Sparkles className="size-3" />
            odela 0.1
          </Badge>
          <DialogTitle>
            {step === 0 ? '本地优先的 agent 工作台' : step === 1 ? '核心已经在本机运行' : '开始工作'}
          </DialogTitle>
          <DialogDescription>
            {step === 0
              ? 'desktop 负责界面，core 持有 session 和 OMP / Pi 进程；关窗不会结束会话。'
              : step === 1
                ? '左侧是 core 的会话。右侧可以打开浏览器、文件和终端，全部在当前 workspace 内工作。'
                : '所有操作都在本机完成；密钥不会进入 renderer，浏览器页面按 untrusted 处理。'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 rounded-lg border border-border bg-card/50 p-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <Check className="size-3.5 text-emerald-400" />
            core 探测、拉起与 token 都在 main
          </div>
          <div className="flex items-center gap-2">
            <Globe2 className="size-3.5" />
            browser 使用独立 session 分区
          </div>
          <div className="flex items-center gap-2">
            <Folder className="size-3.5" />
            files 与 terminal 绑定当前 session 的 cwd
          </div>
        </div>

        <DialogFooter>
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep((current) => current - 1)}>
              上一步
            </Button>
          ) : null}
          {step < 2 ? (
            <Button className="gap-1.5" onClick={() => setStep((current) => current + 1)}>
              下一步
              <ArrowRight className="size-3.5" />
            </Button>
          ) : (
            <Button onClick={finish}>开始使用</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
