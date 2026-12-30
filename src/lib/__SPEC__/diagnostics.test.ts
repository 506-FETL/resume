// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'

let diagnostics: typeof import('../diagnostics')

beforeEach(async () => {
  vi.resetModules()
  diagnostics = await import('../diagnostics')

  const listeners = vi.spyOn(window, 'addEventListener')

  return () => {
    for (const [type, listener] of listeners.mock.calls) {
      window.removeEventListener(type, listener)
    }

    delete window.gresumeDiagnostics
    sessionStorage.removeItem('gresume:diagnostics')
    vi.unstubAllGlobals()
  }
})

function enableDiagnostics() {
  sessionStorage.setItem('gresume:diagnostics', '1')
  diagnostics.startDiagnostics()

  return window.gresumeDiagnostics!
}

test('默认关闭，无法读取会话存储时也不影响请求和保存', async () => {
  diagnostics.startDiagnostics()
  expect(window).not.toHaveProperty('gresumeDiagnostics')

  vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => {
    throw new DOMException('禁止访问', 'SecurityError')
  })

  diagnostics.startDiagnostics()

  const response = new Response()
  const now = vi.spyOn(performance, 'now')

  vi.spyOn(globalThis, 'fetch').mockResolvedValue(response)
  expect(await diagnostics.measureRequest('/test')).toBe(response)
  expect(await diagnostics.measureSave(async () => '已保存')).toBe('已保存')
  expect(now).not.toHaveBeenCalled()
  expect(window).not.toHaveProperty('gresumeDiagnostics')
})

test('重复启动只监听一次，记录浏览器错误类型和 LCP 候选时间', () => {
  const observe = vi.fn()

  vi.stubGlobal(
    'PerformanceObserver',
    class {
      static supportedEntryTypes = ['largest-contentful-paint']

      constructor(
        callback: (list: { getEntries: () => { startTime: number }[] }) => void,
      ) {
        callback({ getEntries: () => [{ startTime: 12.6 }] })
      }

      observe = observe
    },
  )

  const read = enableDiagnostics()

  diagnostics.startDiagnostics()
  window.dispatchEvent(new ErrorEvent('error', { message: '私人内容' }))
  window.dispatchEvent(new Event('unhandledrejection'))

  expect(observe).toHaveBeenCalledExactlyOnceWith({
    type: 'largest-contentful-paint',
    buffered: true,
  })

  expect(read()).toEqual([
    { op: 'lcp', result: 'ok', ms: 13 },
    { op: 'script', result: 'failed', ms: 0 },
    { op: 'rejection', result: 'failed', ms: 0 },
  ])
})

test('只保留最近一百条样本，修改读出的快照不影响后续读取', () => {
  const read = enableDiagnostics()

  for (let index = 0; index < 105; index++) {
    diagnostics.record('lcp', 'ok', index)
  }

  const data = read()

  expect(data).toHaveLength(100)
  expect(data[0].ms).toBe(5)
  expect(data.at(-1)?.ms).toBe(104)

  data[0].ms = -1
  expect(read()[0].ms).toBe(5)
})

test('请求和保存保留原始结果与异常，样本只包含类型、状态和耗时', async () => {
  const read = enableDiagnostics()
  const { measureRequest, measureSave } = diagnostics
  const success = new Response('文件名')
  const forbidden = new Response(null, { status: 403 })
  const aborted = new DOMException('私人内容', 'AbortError')
  const url = 'https://demo.invalid/?key=密钥'

  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(success)
    .mockResolvedValueOnce(forbidden)
    .mockRejectedValueOnce(aborted)

  vi.spyOn(performance, 'now').mockReturnValueOnce(10).mockReturnValue(25)

  expect(await measureRequest(url)).toBe(success)
  expect(await measureRequest(url)).toBe(forbidden)
  await expect(measureRequest(url)).rejects.toBe(aborted)
  expect(await measureSave(async () => '姓名')).toBe('姓名')
  await expect(measureSave(() => Promise.reject(aborted))).rejects.toBe(aborted)

  expect(read()).toEqual([
    { op: 'request', result: 'ok', ms: 15 },
    { op: 'request', result: 'failed', ms: 0 },
    { op: 'request', result: 'cancelled', ms: 0 },
    { op: 'save', result: 'ok', ms: 0 },
    { op: 'save', result: 'failed', ms: 0 },
  ])
})

test('后台任务区分普通失败、请求中止和查询取消', async () => {
  const read = enableDiagnostics()
  const { backgroundFailure } = diagnostics

  await Promise.reject(new Error('私人内容')).catch(backgroundFailure.save)
  backgroundFailure.request(new DOMException('内容', 'AbortError'))
  backgroundFailure.request(new Error('CancelledError'))

  expect(read()).toEqual([
    { op: 'save', result: 'failed', ms: 0 },
    { op: 'request', result: 'cancelled', ms: 0 },
    { op: 'request', result: 'cancelled', ms: 0 },
  ])
})
