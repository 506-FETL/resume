import { afterEach, expect, it, vi } from 'vitest'
import { createDebouncedMirror } from '../mirror-debounce'

afterEach(() => {
  vi.useRealTimers()
})

it('合并连续编辑，退出时只补写最后一次，取消不落盘', () => {
  vi.useFakeTimers()

  const write = vi.fn()
  const mirror = createDebouncedMirror(write, 50)

  mirror.run('甲')
  mirror.run('乙')
  vi.advanceTimersByTime(50)
  mirror.run('丙')
  mirror.flush()
  mirror.flush()
  mirror.run('丁')
  mirror.cancel()
  vi.advanceTimersByTime(50)
  expect(write.mock.calls).toEqual([['乙'], ['丙']])
})
