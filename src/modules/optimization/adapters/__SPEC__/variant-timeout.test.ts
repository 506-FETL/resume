import { it, expect, afterEach, vi } from 'vitest'
import { readVariantModel } from '../variant-timeout'

afterEach(() => {
  vi.useRealTimers()
})

it('超时时主动中断模型并清理定时器', async () => {
  vi.useFakeTimers()

  const read = vi.fn((_ctrl: AbortController) => new Promise(() => {}))
  const task = readVariantModel(new AbortController().signal, read)
  const failure = expect(task).rejects.toThrow('岗位定制超时')

  await vi.runAllTimersAsync()
  await failure
  expect(read.mock.calls[0][0].signal.aborted).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})
