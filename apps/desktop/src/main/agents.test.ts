import { describe, expect, it } from 'vitest'
import { agentInstallInvocation } from './agents'

describe('agentInstallInvocation', () => {
  it('uses the official shell installer on macOS and Linux', () => {
    expect(agentInstallInvocation('pi', 'darwin').display).toBe(
      'curl -fsSL https://pi.dev/install.sh | sh'
    )
    expect(agentInstallInvocation('pi', 'linux').display).toBe(
      'curl -fsSL https://pi.dev/install.sh | sh'
    )
  })

  it('uses the official PowerShell installer on Windows', () => {
    const pi = agentInstallInvocation('pi', 'win32')
    expect(pi.command).toBe('powershell.exe')
    expect(pi.display).toBe('irm https://pi.dev/install.ps1 | iex')
  })
})
