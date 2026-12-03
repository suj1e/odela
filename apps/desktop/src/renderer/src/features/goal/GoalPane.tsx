import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pause, Play, Plus, Target, Trash2 } from 'lucide-react'
import type { WorkspaceGoal, WorkspaceGoalState } from '@shared/protocol'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item'

export function GoalPane({ sessionId }: { sessionId: string }): React.JSX.Element {
  const { t } = useTranslation()
  const [goal, setGoal] = useState<WorkspaceGoal | null>(null)
  const [state, setState] = useState<WorkspaceGoalState | null>(null)
  const [objective, setObjective] = useState('')
  const [budget, setBudget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const off = window.odela.core.onEvent((event) => {
      if (event.sessionId !== sessionId || event.type !== 'goal.updated') return
      if (!active) return
      setGoal(event.goal ?? null)
      setState(event.state ?? null)
    })
    void window.odela.core.goal(sessionId, 'get').catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : t('session.goal.readFailed'))
    })
    return () => {
      active = false
      off()
    }
  }, [sessionId])

  async function act(op: 'create' | 'resume' | 'pause' | 'drop'): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const tokenBudget = Number(budget)
      await window.odela.core.goal(
        sessionId,
        op,
        op === 'create' ? objective.trim() : undefined,
        op === 'create' && Number.isFinite(tokenBudget) && tokenBudget > 0 ? tokenBudget : undefined
      )
      if (op === 'create') setObjective('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('session.goal.actionFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <Target className="size-3.5 text-muted-foreground" />
        <span className="text-xs font-medium">{t('session.goal.header')}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 text-xs">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {goal ? (
          <Item variant="outline" className="flex-col items-stretch">
            <ItemContent>
              <ItemTitle className="line-clamp-none">{goal.objective}</ItemTitle>
              <ItemDescription className="text-xs">
                {goal.status} · {goal.tokensUsed.toLocaleString()} tokens
                {goal.tokenBudget ? ` / ${goal.tokenBudget.toLocaleString()}` : ''}
              </ItemDescription>
              {state?.mode ? (
                <ItemDescription className="text-xs">
                  {t('session.goal.mode', { mode: state.mode })}
                </ItemDescription>
              ) : null}
            </ItemContent>
            <ItemActions className="justify-start">
              {goal.status === 'paused' ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('resume')}>
                  <Play data-icon="inline-start" />
                  {t('session.goal.resume')}
                </Button>
              ) : goal.status === 'active' ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('pause')}>
                  <Pause data-icon="inline-start" />
                  {t('session.goal.pause')}
                </Button>
              ) : null}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('drop')}>
                <Trash2 data-icon="inline-start" />
                {t('session.goal.drop')}
              </Button>
            </ItemActions>
          </Item>
        ) : (
          <FieldGroup className="gap-3">
            <p className="text-muted-foreground">{t('session.goal.empty')}</p>
            <Field>
              <FieldLabel htmlFor="goal-objective">{t('session.goal.objectiveLabel')}</FieldLabel>
              <Input
                id="goal-objective"
                value={objective}
                onChange={(event) => setObjective(event.target.value)}
                placeholder={t('session.goal.objectivePlaceholder')}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="goal-budget">{t('session.goal.budgetLabel')}</FieldLabel>
              <Input
                id="goal-budget"
                value={budget}
                onChange={(event) => setBudget(event.target.value)}
                placeholder={t('session.goal.budgetPlaceholder')}
                inputMode="numeric"
              />
            </Field>
            <Button
              size="sm"
              className="w-fit"
              disabled={busy || !objective.trim()}
              onClick={() => void act('create')}
            >
              <Plus data-icon="inline-start" />
              {t('session.goal.create')}
            </Button>
          </FieldGroup>
        )}
      </div>
    </div>
  )
}
