// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import {
  backgroundFailure,
  startDiagnostics,
  record,
  measureSave,
  measureRequest,
} from '../diagnostics'

test('默认关闭，主动开启后只在本页保留最近一百次结果及毫秒数', async () => {
  startDiagnostics()
  expect(window).not.toHaveProperty('gresumeDiagnostics')
  sessionStorage.setItem('gresume:diagnostics', '1')
  startDiagnostics()

  const read = Reflect.get(window, 'gresumeDiagnostics')
  const error = new Error('私人内容')

  for (let index = 0; index < 105; index++) record('lcp', 'ok', index)
  expect(read()[0].ms).toBe(5)

  const save = async () => {
    throw error
  }

  await expect(measureSave(save)).rejects.toBe(error)
  expect(await measureSave(async () => '姓名')).toBe('姓名')

  const response = new Response('文件名', { status: 403 })

  vi.spyOn(globalThis, 'fetch').mockResolvedValue(response)
  expect(await measureRequest('https://demo.invalid/?key=密钥')).toBe(response)

  vi.spyOn(globalThis, 'fetch').mockRejectedValue(
    new DOMException('内容', 'AbortError'),
  )

  await expect(measureRequest('https://demo.invalid')).rejects.toMatchObject({
    name: 'AbortError',
  })

  window.dispatchEvent(new ErrorEvent('error', { error }))

  await Promise.reject(error).catch(backgroundFailure.save)

  await Promise.reject(new DOMException('私人内容', 'AbortError')).catch(
    backgroundFailure.request,
  )

  const data = read()

  expect(data.slice(-2)).toEqual([
    { op: 'save', result: 'failed', ms: 0 },
    { op: 'request', result: 'cancelled', ms: 0 },
  ])

  expect(data).toHaveLength(100)

  expect(
    data.slice(-7, -2).map(({ result }: { result: string }) => result),
  ).toEqual(['failed', 'ok', 'failed', 'cancelled', 'failed'])

  expect(JSON.stringify(data)).not.toMatch(/私人|内容|姓名|文件名|demo|密钥/)
  data[0].ms = -1
  expect(read()[0].ms).toBeGreaterThan(0)
})
