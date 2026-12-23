import { CircleAlertIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { BOT_NAME_PATTERN } from '@shared/defaults'
import type { Bot, UpdateBotInput } from '@shared/protocol'
import { BridgeCallError, describeBridgeError } from '@/bridge/desktop-bridge'
import { BlobAvatar, type AvatarValue } from './blob-avatar'
import { AvatarPatterns, ColorSwatches } from './bot-appearance-fields'

type EditErrorField = 'name' | 'color' | 'avatar' | 'general'

function classifyEditError(cause: unknown): { field: EditErrorField; message: string } {
  if (cause instanceof BridgeCallError) {
    if (cause.code === -32003 || cause.kind === 'invalid_bot_name') {
      return { field: 'name', message: '名字不合法：只能用小写字母、数字、- 和 _，以字母或数字开头。' }
    }
    if (cause.code === -32004 || cause.kind === 'invalid_color') {
      return { field: 'color', message: '头像颜色无效，请重新选择。' }
    }
    if (cause.code === -32602 || cause.kind === 'invalid_params') {
      // daemon 契约中重名与非法 avatar 同为 -32602 invalid_params；仅作同 kind 子类细化，其他回退通用错误。
      if (/already taken|already exists|duplicate/i.test(cause.message)) {
        return { field: 'name', message: '名字已被其他 Bot 使用，请换一个名字。' }
      }
      if (/avatar/i.test(cause.message)) {
        return { field: 'avatar', message: '头像图案无效，请重新选择。' }
      }
      return { field: 'general', message: '保存失败：内容无效，请检查后重试。' }
    }
  }
  return { field: 'general', message: `无法保存修改：${describeBridgeError(cause)}。请重试。` }
}

interface EditBotDialogProps {
  open: boolean
  bot: Bot | null
  online: boolean
  onOpenChange: (open: boolean) => void
  onUpdate: (input: UpdateBotInput) => Promise<Bot>
  onUpdated: (bot: Bot) => void
}

export function EditBotDialog({ open, bot, online, onOpenChange, onUpdate, onUpdated }: EditBotDialogProps) {
  const [name, setName] = useState('')
  const [color, setColor] = useState('')
  const [avatar, setAvatar] = useState<AvatarValue>('blob-0')
  const [nameError, setNameError] = useState<string | null>(null)
  const [colorError, setColorError] = useState<string | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open || !bot) return
    setName(bot.name)
    setColor(bot.color)
    setAvatar(bot.avatar)
    setNameError(null)
    setColorError(null)
    setAvatarError(null)
    setSaveError(null)
    setSaving(false)
  }, [open, bot])

  if (!bot) return null
  const trimmed = name.trim()
  const dirty = trimmed !== bot.name || color !== bot.color || avatar !== bot.avatar

  const close = () => onOpenChange(false)

  const submit = async () => {
    if (saving || !online) return
    if (!BOT_NAME_PATTERN.test(trimmed)) {
      setNameError('名字只能用小写字母、数字、- 和 _，以字母或数字开头。')
      return
    }
    setNameError(null)
    setColorError(null)
    setAvatarError(null)
    setSaveError(null)
    const input: UpdateBotInput = { id: bot.id }
    if (trimmed !== bot.name) input.name = trimmed
    if (color !== bot.color) input.color = color
    if (avatar !== bot.avatar) input.avatar = avatar
    if (!input.name && !input.color && !input.avatar) return
    setSaving(true)
    try {
      const updated = await onUpdate(input)
      close()
      onUpdated(updated)
    } catch (cause) {
      const mapped = classifyEditError(cause)
      if (mapped.field === 'name') setNameError(mapped.message)
      else if (mapped.field === 'color') setColorError(mapped.message)
      else if (mapped.field === 'avatar') setAvatarError(mapped.message)
      else setSaveError(mapped.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && saving) return
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle>编辑 {bot.name}</DialogTitle>
          <DialogDescription>修改显示名、头像颜色和图案。</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="flex items-center gap-3.5 rounded-xl border bg-muted/40 p-3">
            <BlobAvatar color={color} avatar={avatar} seed={trimmed || bot.id} className="size-14 shrink-0" />
            <div className="flex min-w-0 flex-col gap-1">
              <span className="truncate text-sm font-semibold">{trimmed || bot.name}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                工作目录与 hc 终端名保持不变：{bot.workspace}
              </span>
            </div>
          </div>

          <FieldGroup>
            <Field data-invalid={Boolean(nameError)}>
              <FieldLabel htmlFor="edit-bot-name">名字</FieldLabel>
              <Input
                id="edit-bot-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setNameError(null)
                }}
                aria-invalid={Boolean(nameError)}
                maxLength={32}
                spellCheck={false}
                disabled={saving}
              />
              <FieldDescription>小写字母、数字、- 和 _，1–32 位，以字母或数字开头。</FieldDescription>
              {nameError ? <FieldError>{nameError}</FieldError> : null}
            </Field>

            <Field data-invalid={Boolean(colorError)}>
              <FieldLabel id="edit-bot-color-label">头像颜色</FieldLabel>
              <ColorSwatches
                value={color}
                onChange={(value) => {
                  setColor(value)
                  setColorError(null)
                }}
                disabled={saving}
                labelledBy="edit-bot-color-label"
              />
              {colorError ? <FieldError>{colorError}</FieldError> : null}
            </Field>

            <Field data-invalid={Boolean(avatarError)}>
              <FieldLabel id="edit-bot-avatar-label">头像图案</FieldLabel>
              <AvatarPatterns
                color={color}
                value={avatar}
                onChange={(next) => {
                  setAvatar(next)
                  setAvatarError(null)
                }}
                disabled={saving}
                labelledBy="edit-bot-avatar-label"
              />
              {avatarError ? <FieldError>{avatarError}</FieldError> : null}
            </Field>
          </FieldGroup>

          {!online ? (
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden="true" />
              <AlertTitle>无法连接 odela，请稍后重试。</AlertTitle>
            </Alert>
          ) : null}
          {saveError ? (
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden="true" />
              <AlertDescription>{saveError}</AlertDescription>
            </Alert>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={close}>
              取消
            </Button>
            <Button type="submit" disabled={saving || !online || !dirty}>
              {saving ? <Spinner aria-label="正在保存" /> : null}
              保存修改
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
