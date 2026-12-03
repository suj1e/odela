import { describe, expect, it } from 'vitest'
import { agentInstallInvocation } from './agents'

describe('agentInstallInvocation', () => {
  it('uses the official shell installers on macOS and Linux', () => {
    expect(agentInstallInvocation('omp', 'darwin').display).toBe(
      'curl -fsSL https://omp.sh/install | sh'
    )
    expect(agentInstallInvocation('pi', 'linux').display).toBe(
      'curl -fsSL https://pi.dev/install.sh | sh'
    )
  })

  it('uses the official PowerShell installers on Windows', () => {
    const omp = agentInstallInvocation('omp', 'win32')
    expect(omp.command).toBe('powershell.exe')
    expect(omp.display).toBe('irm https://omp.sh/install.ps1 | iex')
    expect(agentInstallInvocation('pi', 'win32').display).toBe(
      'irm https://pi.dev/install.ps1 | iex'
    )
  })
})
