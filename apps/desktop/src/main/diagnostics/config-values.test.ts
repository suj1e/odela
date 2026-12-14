import { describe, expect, it } from 'vitest'
import { DEFAULT_DIAGNOSTICS, resolveDiagnosticsConfig } from './config-values'

describe('diagnostics config', () => {
  it('uses defaults for an empty or partial file', () => {
    expect(resolveDiagnosticsConfig({}, {})).toEqual(DEFAULT_DIAGNOSTICS)
    expect(resolveDiagnosticsConfig({ mainLog: false }, {})).toEqual({
      ...DEFAULT_DIAGNOSTICS,
      mainLog: false
    })
  })

  it('reads each boolean switch from diagnostics.json', () => {
    expect(
      resolveDiagnosticsConfig(
        { mainLog: false, crashDumps: false, chromiumLog: true },
        {}
      )
    ).toEqual({ mainLog: false, crashDumps: false, chromiumLog: true })
  })

  it('turns everything off with the master env switch', () => {
    expect(resolveDiagnosticsConfig({ chromiumLog: true }, { ODELA_DIAGNOSTICS: '0' })).toEqual({
      mainLog: false,
      crashDumps: false,
      chromiumLog: false
    })
  })

  it('lets per-diagnostic env vars override the file', () => {
    expect(
      resolveDiagnosticsConfig(
        { mainLog: true, crashDumps: true, chromiumLog: false },
        { ODELA_CRASH_DUMPS: '0', ODELA_CHROMIUM_LOG: '1' }
      )
    ).toEqual({ mainLog: true, crashDumps: false, chromiumLog: true })
  })
})
