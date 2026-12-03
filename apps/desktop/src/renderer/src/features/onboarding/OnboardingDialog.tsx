import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  const { t } = useTranslation()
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
            <Sparkles />
            odela 0.1
          </Badge>
          <DialogTitle>
            {step === 0
              ? t('onboarding.title.intro')
              : step === 1
                ? t('onboarding.title.core')
                : t('onboarding.title.start')}
          </DialogTitle>
          <DialogDescription>
            {step === 0
              ? t('onboarding.description.intro')
              : step === 1
                ? t('onboarding.description.core')
                : t('onboarding.description.start')}
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col gap-2 rounded-lg border border-border bg-state-hover p-3 text-xs text-muted-foreground">
          <li className="flex items-center gap-2">
            <Check className="size-3.5 text-chart-2" />
            {t('onboarding.feature.core')}
          </li>
          <li className="flex items-center gap-2">
            <Globe2 className="size-3.5" />
            {t('onboarding.feature.browser')}
          </li>
          <li className="flex items-center gap-2">
            <Folder className="size-3.5" />
            {t('onboarding.feature.files')}
          </li>
        </ul>

        <DialogFooter>
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep((current) => current - 1)}>
              {t('onboarding.action.back')}
            </Button>
          ) : null}
          {step < 2 ? (
            <Button className="gap-1.5" onClick={() => setStep((current) => current + 1)}>
              {t('onboarding.action.next')}
              <ArrowRight data-icon="inline-end" />
            </Button>
          ) : (
            <Button onClick={finish}>{t('onboarding.action.finish')}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
