import {
  Archive,
  Check,
  FileJson,
  History,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  Sparkles
} from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import type { WorkspaceSnapshot } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'

export function SessionMenu({
  session,
  capabilities,
  runtime,
  onNew,
  onRename,
  onCompact,
  onApproval,
  onControl,
  onHistory,
  onInfo
}: {
  session: SessionSummary | null
  capabilities: WorkspaceSnapshot['capabilities'] | null
  runtime: WorkspaceSnapshot['state'] | null
  onNew: () => void
  onRename: () => void
  onCompact: () => void
  onApproval: (mode: string) => void
  onControl: (op: string, enabled?: boolean, mode?: string) => void
  onHistory: () => void
  onInfo: () => void
}): React.JSX.Element {
  const supports = (op: string): boolean =>
    (capabilities?.runtimeControls as string[] | undefined)?.includes(op) ??
    capabilities?.runtimeControl === true
  const anyQueueMode =
    supports('steering-mode') || supports('follow-up-mode') || supports('interrupt-mode')
  const anyRuntime =
    supports('auto-compaction') ||
    supports('fast-mode') ||
    supports('slow-mode') ||
    supports('auto-retry') ||
    supports('abort-retry') ||
    supports('cycle-model') ||
    supports('cycle-thinking') ||
    anyQueueMode
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="会话操作"
          title="会话操作"
          disabled={!session}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={onNew}>
            <Sparkles />
            新建会话
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={onRename}>
            <Pencil />
            重命名会话
          </DropdownMenuItem>
          <DropdownMenuItem disabled={capabilities?.compaction === false} onSelect={onCompact}>
            <Archive />
            压缩上下文
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {anyRuntime ? (
          <DropdownMenuGroup>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Sparkles />
                运行控制
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-52">
                <DropdownMenuGroup>
                  {supports('auto-compaction') ? (
                    <DropdownMenuCheckboxItem
                      checked={runtime?.autoCompactionEnabled ?? false}
                      onCheckedChange={(checked) => onControl('auto-compaction', checked)}
                    >
                      自动压缩
                    </DropdownMenuCheckboxItem>
                  ) : null}
                  {supports('fast-mode') ? (
                    <DropdownMenuCheckboxItem
                      checked={runtime?.fastModeEnabled ?? false}
                      onCheckedChange={(checked) => onControl('fast-mode', checked)}
                    >
                      Fast mode
                    </DropdownMenuCheckboxItem>
                  ) : null}
                  {supports('auto-retry') ? (
                    <DropdownMenuCheckboxItem
                      checked={runtime?.autoRetryEnabled ?? false}
                      onCheckedChange={(checked) => onControl('auto-retry', checked)}
                    >
                      自动重试
                    </DropdownMenuCheckboxItem>
                  ) : null}
                  {supports('slow-mode') ? (
                    <DropdownMenuCheckboxItem
                      checked={runtime?.slowModeEnabled ?? false}
                      disabled={runtime?.slowModeSupported === false}
                      onCheckedChange={(checked) => onControl('slow-mode', checked)}
                    >
                      Slow mode
                    </DropdownMenuCheckboxItem>
                  ) : null}
                  {anyQueueMode ? (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>队列调度</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-52">
                        <DropdownMenuGroup>
                          {supports('steering-mode') ? (
                            <>
                              <DropdownMenuLabel>Steering</DropdownMenuLabel>
                              <DropdownMenuRadioGroup
                                value={runtime?.steeringMode ?? 'one-at-a-time'}
                                onValueChange={(mode) => onControl('steering-mode', undefined, mode)}
                              >
                                <DropdownMenuRadioItem value="one-at-a-time">one at a time</DropdownMenuRadioItem>
                                <DropdownMenuRadioItem value="all">all</DropdownMenuRadioItem>
                              </DropdownMenuRadioGroup>
                            </>
                          ) : null}
                          {supports('follow-up-mode') ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuLabel>Follow-up</DropdownMenuLabel>
                              <DropdownMenuRadioGroup
                                value={runtime?.followUpMode ?? 'one-at-a-time'}
                                onValueChange={(mode) => onControl('follow-up-mode', undefined, mode)}
                              >
                                <DropdownMenuRadioItem value="one-at-a-time">one at a time</DropdownMenuRadioItem>
                                <DropdownMenuRadioItem value="all">all</DropdownMenuRadioItem>
                              </DropdownMenuRadioGroup>
                            </>
                          ) : null}
                          {supports('interrupt-mode') ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuLabel>Interrupt</DropdownMenuLabel>
                              <DropdownMenuRadioGroup
                                value={runtime?.interruptMode ?? 'immediate'}
                                onValueChange={(mode) => onControl('interrupt-mode', undefined, mode)}
                              >
                                <DropdownMenuRadioItem value="immediate">immediate</DropdownMenuRadioItem>
                                <DropdownMenuRadioItem value="wait">wait</DropdownMenuRadioItem>
                              </DropdownMenuRadioGroup>
                            </>
                          ) : null}
                        </DropdownMenuGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  ) : null}
                  {supports('cycle-model') ? (
                    <DropdownMenuItem onSelect={() => onControl('cycle-model')}>切换模型</DropdownMenuItem>
                  ) : null}
                  {supports('cycle-thinking') ? (
                    <DropdownMenuItem onSelect={() => onControl('cycle-thinking')}>切换推理</DropdownMenuItem>
                  ) : null}
                  {supports('abort-retry') ? (
                    <DropdownMenuItem onSelect={() => onControl('abort-retry')}>停止自动重试</DropdownMenuItem>
                  ) : null}
                  {supports('cache-warming') ? (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>缓存预热</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-44">
                        <DropdownMenuGroup>
                          <DropdownMenuItem onSelect={() => onControl('cache-warming', undefined, 'off')}>off</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onControl('cache-warming', undefined, 'streaming')}>streaming</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onControl('cache-warming', undefined, 'idle')}>idle</DropdownMenuItem>
                        </DropdownMenuGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  ) : null}
                </DropdownMenuGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </DropdownMenuGroup>
        ) : null}
        <DropdownMenuGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <ShieldCheck />
              审批模式
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-48">
              <DropdownMenuGroup>
                {[
                  ['always-ask', '每次询问'],
                  ['write', '自动接受编辑'],
                  ['yolo', '完全访问']
                ].map(([mode, label]) => (
                  <DropdownMenuItem key={mode} onSelect={() => onApproval(mode)}>
                    <Check
                      className={session?.approvalMode === mode ? 'opacity-100' : 'opacity-0'}
                    />
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={onHistory}>
            <History />
            会话历史
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onInfo}>
            <FileJson />
            会话信息
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
