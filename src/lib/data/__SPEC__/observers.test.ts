import * as diagnostics from '@/lib/diagnostics'
import { expect, it, vi } from 'vitest'
import { createObservers } from '../observers'

it('隔离同步、异步与诊断自身的错误，按发出时的监听列表通知一次', async () => {
  const failed = vi.fn()
  const late = vi.fn()
  const events = createObservers<[value: string]>(failed)

  const unsubscribe = events.onFailure(() => {
    throw new Error('diagnostic')
  })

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
  expect(failed).toHaveBeenCalledTimes(2)
  stop()
  stopAsync()
  unsubscribe()
  events.publish('b')
  expect(late).toHaveBeenCalledExactlyOnceWith('b')
  expect(failed).toHaveBeenCalledTimes(2)
})

it('未订阅异常时记录脱敏故障，订阅异常本身失败也会留下诊断', async () => {
  const sample = vi.spyOn(diagnostics, 'record')
  const events = createObservers<[]>()

  events.subscribe(() => {
    throw Error('私有内容')
  })

  events.publish()

  events.onFailure(async () => {
    throw Error('另一个错误')
  })

  events.publish()
  await Promise.resolve()

  expect(sample.mock.calls).toEqual([
    ['projection', 'failed'],
    ['projection', 'failed'],
  ])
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
