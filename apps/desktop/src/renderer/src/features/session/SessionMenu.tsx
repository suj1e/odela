import {
  Archive,
  Check,
  FileJson,
  History,
  MoreHorizontal,
  Pencil,
  Sparkles
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { SessionSummary } from '@shared/ipc'
import type { WorkspaceSnapshot } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'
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
  onControl: (op: string, enabled?: boolean, mode?: string) => void
  onHistory: () => void
  onInfo: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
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
      <Hint label={t('session.menu.actionsAria')}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('session.menu.actionsAria')}
            disabled={!session}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" side="bottom" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={onNew}>
            <Sparkles />
            {t('session.menu.new')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={onRename}>
            <Pencil />
            {t('session.menu.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={capabilities?.compaction === false} onSelect={onCompact}>
            <Archive />
            {t('session.menu.compact')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {anyRuntime ? (
          <DropdownMenuGroup>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Sparkles />
                {t('session.menu.runtime')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-52">
                <DropdownMenuGroup>
                  {supports('auto-compaction') ? (
                    <DropdownMenuCheckboxItem
                      checked={runtime?.autoCompactionEnabled ?? false}
                      onCheckedChange={(checked) => onControl('auto-compaction', checked)}
                    >
                      {t('session.menu.autoCompaction')}
                    </DropdownMenuCheckboxItem>
                  ) : null}
                  {supports('fast-mode') ? (
                    <DropdownMenuCheckboxItem
                      checked={runtime?.fastModeEnabled ?? false}
                      onCheckedChange={(checked) => onControl('fast-mode', checked)}
                    >
                      {t('session.menu.fastMode')}
                    </DropdownMenuCheckboxItem>
                  ) : null}
                  {supports('auto-retry') ? (
                    <DropdownMenuCheckboxItem
                      checked={runtime?.autoRetryEnabled ?? false}
                      onCheckedChange={(checked) => onControl('auto-retry', checked)}
                    >
                      {t('session.menu.autoRetry')}
                    </DropdownMenuCheckboxItem>
                  ) : null}
                  {supports('slow-mode') ? (
                    <DropdownMenuCheckboxItem
                      checked={runtime?.slowModeEnabled ?? false}
                      disabled={runtime?.slowModeSupported === false}
                      onCheckedChange={(checked) => onControl('slow-mode', checked)}
                    >
                      {t('session.menu.slowMode')}
                    </DropdownMenuCheckboxItem>
                  ) : null}
                  {anyQueueMode ? (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>{t('session.menu.queue')}</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-52">
                        <DropdownMenuGroup>
                          {supports('steering-mode') ? (
                            <>
                              <DropdownMenuLabel>{t('session.menu.steering')}</DropdownMenuLabel>
                              <DropdownMenuRadioGroup
                                value={runtime?.steeringMode ?? 'one-at-a-time'}
                                onValueChange={(mode) => onControl('steering-mode', undefined, mode)}
                              >
                                <DropdownMenuRadioItem value="one-at-a-time">{t('session.menu.oneAtATime')}</DropdownMenuRadioItem>
                                <DropdownMenuRadioItem value="all">{t('session.menu.all')}</DropdownMenuRadioItem>
                              </DropdownMenuRadioGroup>
                            </>
                          ) : null}
                          {supports('follow-up-mode') ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuLabel>{t('session.menu.followUp')}</DropdownMenuLabel>
                              <DropdownMenuRadioGroup
                                value={runtime?.followUpMode ?? 'one-at-a-time'}
                                onValueChange={(mode) => onControl('follow-up-mode', undefined, mode)}
                              >
                                <DropdownMenuRadioItem value="one-at-a-time">{t('session.menu.oneAtATime')}</DropdownMenuRadioItem>
                                <DropdownMenuRadioItem value="all">{t('session.menu.all')}</DropdownMenuRadioItem>
                              </DropdownMenuRadioGroup>
                            </>
                          ) : null}
                          {supports('interrupt-mode') ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuLabel>{t('session.menu.interrupt')}</DropdownMenuLabel>
                              <DropdownMenuRadioGroup
                                value={runtime?.interruptMode ?? 'immediate'}
                                onValueChange={(mode) => onControl('interrupt-mode', undefined, mode)}
                              >
                                <DropdownMenuRadioItem value="immediate">{t('session.menu.immediate')}</DropdownMenuRadioItem>
                                <DropdownMenuRadioItem value="wait">{t('session.menu.wait')}</DropdownMenuRadioItem>
                              </DropdownMenuRadioGroup>
                            </>
                          ) : null}
                        </DropdownMenuGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  ) : null}
                  {supports('cycle-model') ? (
                    <DropdownMenuItem onSelect={() => onControl('cycle-model')}>{t('session.menu.cycleModel')}</DropdownMenuItem>
                  ) : null}
                  {supports('cycle-thinking') ? (
                    <DropdownMenuItem onSelect={() => onControl('cycle-thinking')}>{t('session.menu.cycleThinking')}</DropdownMenuItem>
                  ) : null}
                  {supports('abort-retry') ? (
                    <DropdownMenuItem onSelect={() => onControl('abort-retry')}>{t('session.menu.abortRetry')}</DropdownMenuItem>
                  ) : null}
                  {supports('cache-warming') ? (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>{t('session.menu.cacheWarming')}</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-44">
                        <DropdownMenuGroup>
                          <DropdownMenuItem onSelect={() => onControl('cache-warming', undefined, 'off')}>{t('session.menu.cacheOff')}</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onControl('cache-warming', undefined, 'streaming')}>{t('session.menu.cacheStreaming')}</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onControl('cache-warming', undefined, 'idle')}>{t('session.menu.cacheIdle')}</DropdownMenuItem>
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
          <DropdownMenuItem onSelect={onHistory}>
            <History />
            {t('session.menu.history')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onInfo}>
            <FileJson />
            {t('session.menu.info')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
