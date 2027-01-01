// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import {
  rememberAssistantReturnPath as save,
  forgetAssistantReturnPath as clear,
  resolveAssistantReturnPath as resolve,
  serializeInternalLocation,
} from '../../../../routes/assistant/navigation'

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

test('优先使用当前来源，只有明确允许才恢复本次会话路径，旧首页保留参数与锚点', () => {
  const path = serializeInternalLocation({
    pathname: '/',
    search: '?job=1',
    hash: '#apply',
  })

  save(path)
  expect(resolve(null)).toBe('/workspace')
  expect(resolve('/resume', true)).toBe('/resume')
  expect(resolve(undefined, true)).toBe('/workspace?job=1#apply')
  clear()
  expect(resolve(null, true)).toBe('/workspace')
})

test('拒绝外站、回到自身以及浏览器规范化后跳出站点的地址', () => {
  save('/resume')

  for (const path of [
    'https://example.invalid/',
    '//example.invalid',
    '/\\example.invalid',
    '/other/../assistant',
    '/x/..//example.invalid',
    '/%255cexample.invalid',
    '/assistant?x=1',
    '',
  ]) {
    expect(resolve(path)).toBe('/workspace')
    save(path)
    expect(resolve(path, true)).toBe('/resume')
  }
})

test('存储不可用时仍允许站内路径并能回到工作台', () => {
  vi.stubGlobal('sessionStorage', undefined)
  save('/resume')
  clear()
  expect(resolve(undefined, true)).toBe('/workspace')
  expect(resolve('/history')).toBe('/history')
})
