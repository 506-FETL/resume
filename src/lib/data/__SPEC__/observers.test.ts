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
