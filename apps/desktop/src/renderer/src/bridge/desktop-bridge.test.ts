import { describe, expect, it } from 'vitest'
import { BridgeCallError, describeBridgeError } from './desktop-bridge'

describe('describeBridgeError', () => {
  it('maps daemon codes/transports to fixed Chinese copy', () => {
    expect(describeBridgeError(new BridgeCallError({ code: -32001, message: 'bot not found' }))).toBe('Bot 不存在')
    expect(describeBridgeError(new BridgeCallError({ code: -32002, message: 'message not found' }))).toBe('消息不存在')
    expect(describeBridgeError(new BridgeCallError({ code: -32005, message: 'not a question' }))).toBe('消息不是提问')
    expect(describeBridgeError(new BridgeCallError({ code: -32006, message: 'answered' }))).toBe('该问题已被回复')
    expect(describeBridgeError(new BridgeCallError({ code: -32602, message: 'invalid params' }))).toBe('内容无效')
    expect(describeBridgeError(new BridgeCallError({ kind: 'transport', message: 'connect failed' }))).toBe(
      '无法连接 odela',
    )
    expect(describeBridgeError(new BridgeCallError({ message: 'unknown' }))).toBe('无法连接 odela')
    expect(describeBridgeError(new BridgeCallError({ code: -32603, message: 'internal' }))).toBe(
      '操作失败，请重试',
    )
  })
})
