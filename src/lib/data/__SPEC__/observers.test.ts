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
