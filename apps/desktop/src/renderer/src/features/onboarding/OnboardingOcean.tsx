import { OceanBackdrop } from '@/features/background/OceanBackdrop'

const ONBOARDING_IGNORE =
  '[data-onboarding-content],button,a,input,textarea,select,[contenteditable="true"]'

export function OnboardingOcean(): React.JSX.Element {
  return <OceanBackdrop className="onboarding-ocean" ignoreSelector={ONBOARDING_IGNORE} />
}
