import { accessSync, constants } from 'node:fs'
import { dirname } from 'node:path'

export interface AutoInstallSupportInput {
  platform: NodeJS.Platform
  execPath: string
  appImage?: string | undefined
  runCodesign: (execPath: string) => string | null
}

function canWriteDir(path: string): boolean {
  try {
    accessSync(path, constants.W_OK)
    return true
  } catch {
    return false
  }
}

/** 平台/签名是否允许应用内自动安装（ADR-0026）。 */
export function isAutoInstallSupported(input: AutoInstallSupportInput): boolean {
  if (input.platform === 'darwin') {
    const output = input.runCodesign(input.execPath)
    return Boolean(output && /Authority=Developer ID Application/.test(output))
  }
  if (input.platform === 'linux') {
    if (!input.appImage) return false
    return canWriteDir(dirname(input.appImage))
  }
  return true
}
