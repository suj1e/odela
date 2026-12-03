import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceAuthAccount, WorkspaceAuthProvider } from '@shared/protocol'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Empty, EmptyTitle } from '@/components/ui/empty'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldSet,
  FieldTitle
} from '@/components/ui/field'
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item'

export function AccountsSettings({
  open,
  sessionId
}: {
  open: boolean
  sessionId?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [providers, setProviders] = useState<WorkspaceAuthProvider[]>([])
  const [accounts, setAccounts] = useState<WorkspaceAuthAccount[]>([])
  const [authError, setAuthError] = useState<string | null>(null)
  const [authBusy, setAuthBusy] = useState(false)

  async function loadAuth(): Promise<void> {
    if (!sessionId) return
    setAuthError(null)
    try {
      const [nextProviders, nextAccounts] = await Promise.all([
        window.odela.core.authProviders(sessionId),
        window.odela.core.authAccounts(sessionId)
      ])
      setProviders(nextProviders)
      setAccounts(nextAccounts)
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : t('settings.accounts.errors.load'))
    }
  }

  useEffect(() => {
    if (!open || !sessionId) return
    let active = true
    void loadAuth()
    const off = window.odela.core.onEvent((event) => {
      if (!active || event.sessionId !== sessionId || event.type !== 'ui.requested') return
      if (event.request.method === 'open_url') {
        setAuthError(t('settings.accounts.errors.loginHint'))
      }
    })
    return () => {
      active = false
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionId])

  return (
    <FieldGroup className="gap-4">
      <Field orientation="horizontal" className="items-start">
        <FieldContent>
          <FieldTitle>{t('settings.accounts.title')}</FieldTitle>
          <FieldDescription>{t('settings.accounts.description')}</FieldDescription>
        </FieldContent>
        <Button variant="outline" size="sm" onClick={() => void loadAuth()}>
          {t('settings.accounts.refresh')}
        </Button>
      </Field>
      {authError ? (
        <Alert variant="destructive">
          <AlertDescription>{authError}</AlertDescription>
        </Alert>
      ) : null}
      {providers.length === 0 ? (
        <Empty className="flex-none gap-1 border-0 p-3 md:p-3">
          <EmptyTitle className="text-xs font-normal text-muted-foreground">
            {t('settings.accounts.empty')}
          </EmptyTitle>
        </Empty>
      ) : (
        <div className="flex flex-col gap-2">
          {providers.map((provider) => (
            <Item key={provider.id} variant="outline" size="sm">
              <ItemContent>
                <ItemTitle>{provider.name}</ItemTitle>
                <ItemDescription>
                  {provider.authenticated
                    ? t('settings.accounts.status.authenticated')
                    : provider.available
                      ? t('settings.accounts.status.unauthenticated')
                      : t('settings.accounts.status.unavailable')}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={authBusy || !provider.available || !sessionId}
                  onClick={() => {
                    if (!sessionId) return
                    setAuthBusy(true)
                    setAuthError(null)
                    void window.odela.core
                      .authLogin(sessionId, provider.id)
                      .then(() => loadAuth())
                      .catch((reason: unknown) =>
                        setAuthError(
                          reason instanceof Error
                            ? reason.message
                            : t('settings.accounts.errors.loginFailed')
                        )
                      )
                      .finally(() => setAuthBusy(false))
                  }}
                >
                  {provider.authenticated
                    ? t('settings.accounts.relogin')
                    : t('settings.accounts.login')}
                </Button>
              </ItemActions>
            </Item>
          ))}
        </div>
      )}
      {accounts.length > 0 ? (
        <FieldSet>
          <FieldLegend variant="label" className="text-xs text-muted-foreground">
            {t('settings.accounts.savedCredentials')}
          </FieldLegend>
          <FieldGroup className="gap-2">
            {accounts.map((account) => (
              <Item
                key={`${account.provider}-${account.credentialId}`}
                variant="outline"
                size="sm"
              >
                <ItemContent>
                  <ItemTitle>{account.label || account.provider}</ItemTitle>
                  <ItemDescription>{account.detail || account.type}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={authBusy || !sessionId}
                    onClick={() => {
                      if (!sessionId) return
                      setAuthBusy(true)
                      void window.odela.core
                        .authLogout(sessionId, account.provider, account.credentialId)
                        .then(() => loadAuth())
                        .catch((reason: unknown) =>
                          setAuthError(
                            reason instanceof Error
                              ? reason.message
                              : t('settings.accounts.errors.logoutFailed')
                          )
                        )
                        .finally(() => setAuthBusy(false))
                    }}
                  >
                    {t('settings.accounts.remove')}
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </FieldGroup>
        </FieldSet>
      ) : null}
    </FieldGroup>
  )
}
