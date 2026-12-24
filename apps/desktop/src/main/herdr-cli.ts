import { execFile } from 'node:child_process'

export interface HerdrCommandResult {
  ok: boolean
  stdout: string
  errorCode?: string
}

/**
 * 只调用官方 herdr-app CLI（windowsHide，不 shell），不直接碰 herdr-app 内部文件/socket。
 * 失败/超时/未安装返回 ok=false，由集成层静默降级，不阻塞也不弹窗。
 */
export function runHerdrCommand(
  args: readonly string[],
  timeoutMs = 4_000,
): Promise<HerdrCommandResult> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (result: HerdrCommandResult) => {
      if (settled) return
      settled = true
      resolve(result)
    }
    try {
      execFile(
        'herdr-app',
        [...args],
        {
          timeout: timeoutMs,
          windowsHide: true,
          encoding: 'utf8',
          maxBuffer: 4 * 1024 * 1024,
        },
        (error, stdout) => {
          if (!error) {
            finish({ ok: true, stdout: typeof stdout === 'string' ? stdout : '' })
            return
          }
          const err = error as NodeJS.ErrnoException & { killed?: boolean }
          const code =
            typeof error.code === 'string'
              ? error.code
              : error.code !== undefined
                ? String(error.code)
                : err.killed
                  ? 'ETIMEDOUT'
                  : 'EEXEC'
          finish({ ok: false, stdout: typeof stdout === 'string' ? stdout : '', errorCode: code })
        },
      )
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error ? String(error.code) : 'EEXEC'
      finish({ ok: false, stdout: '', errorCode: code })
    }
  })
}
