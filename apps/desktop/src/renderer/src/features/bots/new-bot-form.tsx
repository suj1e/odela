import { CheckIcon, CircleAlertIcon, ShuffleIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { BOT_NAME_PATTERN, BOT_PALETTE } from '@shared/defaults'
import type { Bot, BotSuggestion, CreateBotInput, DaemonConfig, SuggestBotInput } from '@shared/protocol'
import { BridgeCallError, describeBridgeError } from '@/bridge/desktop-bridge'
import { BlobAvatar } from './blob-avatar'

export interface NewBotFormProps {
  online: boolean
  config: DaemonConfig | null
  onEnsureConfig: () => void
  onSuggest: (input: SuggestBotInput) => Promise<BotSuggestion>
  onCreate: (input: CreateBotInput) => Promise<Bot>
  onCreated: (bot: Bot) => void
  onBusyChange: (busy: boolean) => void
  close: () => void
}

interface FormError {
  title: string
  description?: string
}

export function NewBotForm({
  online,
  config,
  onEnsureConfig,
  onSuggest,
  onCreate,
  onCreated,
  onBusyChange,
  close,
}: NewBotFormProps) {
  const [suggestion, setSuggestion] = useState<BotSuggestion | null>(null)
  const [name, setName] = useState('')
  const [color, setColor] = useState('')
  const [nameEdited, setNameEdited] = useState(false)
  const [suggestLoading, setSuggestLoading] = useState(true)
  const [suggestError, setSuggestError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [colorError, setColorError] = useState<string | null>(null)
  const [createError, setCreateError] = useState<FormError | null>(null)
  const [creating, setCreating] = useState(false)

  const loadSuggestion = async () => {
    if (suggestLoading) return
    setSuggestLoading(true)
    setSuggestError(null)
    setCreateError(null)
    setColorError(null)
    try {
      const next = await onSuggest({})
      setSuggestion(next)
      setName(next.name)
      setColor(next.color)
      setNameEdited(false)
      setNameError(null)
    } catch (cause) {
      setSuggestError(`无法获取建议：${describeBridgeError(cause)}。请重试。`)
    } finally {
      setSuggestLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    onEnsureConfig()
    void onSuggest({})
      .then((next) => {
        if (!active) return
        setSuggestion(next)
        setName(next.name)
        setColor(next.color)
      })
      .catch((cause: unknown) => {
        if (active) setSuggestError(`无法获取建议：${describeBridgeError(cause)}。请重试。`)
      })
      .finally(() => {
        if (active) setSuggestLoading(false)
      })
    return () => {
      active = false
    }
    // 只在表单挂载时拉一次建议；回调由 App 稳定传入。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const trimmed = name.trim()
  const previewName = trimmed || '随机名字'
  const previewWorkspace = !trimmed
    ? '创建时生成目录'
    : suggestion && trimmed === suggestion.name
      ? suggestion.workspace
      : config
        ? `${config.workspace_root.replace(/\/$/, '')}/${trimmed}`
        : '创建时生成目录'

  const submit = async () => {
    if (creating || !online || suggestLoading) return
    if (trimmed && !BOT_NAME_PATTERN.test(trimmed)) {
      setNameError('名字只能用小写字母、数字、- 和 _，以字母或数字开头。')
      return
    }
    setCreating(true)
    onBusyChange(true)
    setNameError(null)
    setColorError(null)
    setCreateError(null)
    try {
      const bot = await onCreate({ name: trimmed || undefined, color: color || undefined })
      close()
      onCreated(bot)
    } catch (cause) {
      if (cause instanceof BridgeCallError && cause.code === -32003) {
        setNameError('名字不合法：只能用小写字母、数字、- 和 _，以字母或数字开头。')
      } else if (cause instanceof BridgeCallError && cause.code === -32004) {
        setColorError('头像颜色无效，请重新选择。')
      } else if (cause instanceof BridgeCallError && cause.code === -32007) {
        setCreateError({ title: '无法拉起 Bot 终端', description: 'hc 启动失败。确认 hc 可用后重试。' })
      } else {
        setCreateError({ title: '无法连接 odela，请稍后重试。' })
      }
    } finally {
      setCreating(false)
      onBusyChange(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="flex items-center gap-3.5 rounded-xl border bg-muted/40 p-3">
        {color ? (
          <BlobAvatar color={color} seed={`${trimmed || 'new'}-${color}`} className="size-16 shrink-0" />
        ) : (
          <Skeleton className="size-16 shrink-0 rounded-full" />
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-sm font-semibold">{previewName}</span>
          <span className="truncate font-mono text-xs text-muted-foreground">{previewWorkspace}</span>
        </div>
      </div>

      {suggestError ? (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertDescription>{suggestError}</AlertDescription>
          <AlertAction>
            <Button type="button" variant="outline" size="xs" disabled={suggestLoading} onClick={() => void loadSuggestion()}>
              重试
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      <FieldGroup>
        <Field data-invalid={Boolean(nameError)}>
          <FieldLabel htmlFor="new-bot-name">名字</FieldLabel>
          <div className="flex gap-2">
            <Input
              id="new-bot-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setNameEdited(true)
                setNameError(null)
              }}
              placeholder="给 Bot 起个名字"
              aria-invalid={Boolean(nameError)}
              aria-describedby="new-bot-name-desc"
              autoFocus
              maxLength={32}
              spellCheck={false}
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button
              type="button"
              variant="outline"
              disabled={suggestLoading || creating || !online}
              onClick={() => void loadSuggestion()}
            >
              {suggestLoading ? (
                <Spinner aria-label="正在获取建议" />
              ) : (
                <ShuffleIcon data-icon="inline-start" aria-hidden="true" />
              )}
              换一个
            </Button>
          </div>
          <FieldDescription id="new-bot-name-desc">
            小写字母、数字、- 和 _，1–32 位，以字母或数字开头
          </FieldDescription>
          {nameError ? <FieldError>{nameError}</FieldError> : null}
          {nameEdited && !trimmed ? (
            <FieldDescription>留空将由 daemon 随机生成名字。</FieldDescription>
          ) : null}
        </Field>

        <Field data-invalid={Boolean(colorError)}>
          <FieldLabel id="new-bot-color-label">头像颜色</FieldLabel>
          <ToggleGroup
            type="single"
            value={color}
            onValueChange={(value) => {
              if (!value) return
              setColor(value)
              setColorError(null)
            }}
            aria-labelledby="new-bot-color-label"
            aria-invalid={Boolean(colorError)}
            spacing={2}
            className="flex-wrap"
          >
            {BOT_PALETTE.map((entry) => (
              <ToggleGroupItem
                key={entry.value}
                value={entry.value}
                aria-label={`选择颜色：${entry.label}`}
                style={{ backgroundColor: entry.value }}
                className="size-7 min-w-7 rounded-full border-2 border-transparent p-0 data-[state=on]:border-foreground/80"
              >
                {entry.value === color ? (
                  <CheckIcon className="text-background" aria-hidden="true" />
                ) : null}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {colorError ? <FieldError>{colorError}</FieldError> : null}
        </Field>
      </FieldGroup>

      {!online ? (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>无法连接 odela，请稍后重试。</AlertTitle>
        </Alert>
      ) : null}
      {createError ? (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>{createError.title}</AlertTitle>
          {createError.description ? (
            <AlertDescription>{createError.description}</AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={creating} onClick={close}>
          取消
        </Button>
        <Button type="submit" disabled={creating || !online || suggestLoading}>
          {creating ? <Spinner aria-label="正在创建 Bot" /> : null}
          创建 Bot
        </Button>
      </DialogFooter>
    </form>
  )
}
