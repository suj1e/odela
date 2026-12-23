import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** 产品版本：打包态取 app.getVersion()，开发态回退读取 apps/desktop/package.json。 */
export function resolveProductVersion(
  packaged: boolean,
  appVersion: string,
  appPath: string,
  moduleDir: string,
): string {
  if (packaged) return appVersion
  const candidates = [join(appPath, 'package.json'), join(moduleDir, '../../package.json')]
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(candidate, 'utf8'))
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        typeof (parsed as { version?: unknown }).version === 'string'
      ) {
        return (parsed as { version: string }).version
      }
    } catch {
      // 回退下一个候选路径
    }
  }
  return appVersion
}
