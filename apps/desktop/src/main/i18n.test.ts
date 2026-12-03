import { afterEach, describe, expect, it } from 'vitest'
import { mainT, setMainLanguage } from './i18n'

describe('main process translations', () => {
  afterEach(() => setMainLanguage('zh-CN'))

  it('switches user-facing errors with the renderer language', () => {
    setMainLanguage('en')
    expect(mainT('remote.notReady')).toBe('Remote access service is not ready')
    setMainLanguage('zh-CN')
    expect(mainT('remote.notReady')).toBe('远程访问服务尚未就绪')
  })

  it('interpolates values', () => {
    setMainLanguage('en')
    expect(mainT('remote.exitCode', { code: '1' })).toBe('exit code 1')
  })
})
