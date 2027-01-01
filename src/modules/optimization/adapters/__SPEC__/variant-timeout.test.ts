import { it, expect, afterEach, vi } from 'vitest'
import { readVariantModel } from '../variant-timeout'

afterEach(() => vi.restoreAllMocks())

it('超时会中断请求，手动取消仍按取消处理', async () => {
  for (const manual of [true, false]) {
    const timeout = new AbortController()
    const task = new AbortController()

    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal)

    const read = vi.fn(
      (signal: AbortSignal) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason)),
        ),
    )

    const pending = readVariantModel(task.signal, read)

    if (manual) {
      task.abort()
      await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    } else {
      timeout.abort(new DOMException('', 'TimeoutError'))
      await expect(pending).rejects.toThrow('岗位定制超时')
    }

    expect(read.mock.calls[0][0].aborted).toBe(true)
  }
})
