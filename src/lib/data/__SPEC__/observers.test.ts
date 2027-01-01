import * as diagnostics from '@/lib/diagnostics'
import { expect, it, vi } from 'vitest'
import { createObservers } from '../observers'

it('隔离同步与异步错误，按发出时的监听列表通知一次', async () => {
  const failed = vi.spyOn(diagnostics, 'record')
  const late = vi.fn()
  const events = createObservers<[value: string]>()

  const stop = events.subscribe(() => {
    events.subscribe(late)

    throw new Error('sync')
  })

  const stopAsync = events.subscribe(async () => {
    throw new Error('async')
  })

  const next = vi.fn()

  events.subscribe(next)
  events.publish('a')
  expect(next).toHaveBeenCalledWith('a')
  expect(late).not.toHaveBeenCalled()
  await Promise.resolve()

  expect(failed.mock.calls).toEqual([
    ['projection', 'failed'],
    ['projection', 'failed'],
  ])

  stop()
  stopAsync()
  events.publish('b')
  expect(late).toHaveBeenCalledExactlyOnceWith('b')
  expect(failed).toHaveBeenCalledTimes(2)
})

it('开发模式对同步和异步异常告警，日志不接收监听参数或异常正文', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

  vi.stubEnv('DEV', true)
  vi.stubEnv('TEST', undefined)

  try {
    const events = createObservers<[string]>()

    events.subscribe(() => {
      throw Error('私有正文')
    })

    events.subscribe(async () => {
      throw Error('令牌')
    })

    events.publish('简历')
    await Promise.resolve()
    expect(warn).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/私有正文|令牌|简历/)
  } finally {
    warn.mockRestore()
    vi.unstubAllEnvs()
  }
})
