import { expect, it, vi } from 'vitest'
import type { StreamStructuredJson } from '@/modules/model/contracts/stream'
import { createStructuredRequests } from '../structured'

it('岗位解析通过注入的流能力转发更新与取消，必须收到完整内容', async () => {
  const stream = vi.fn<StreamStructuredJson>(async (_, update) => {
    update?.({ reasoning: '分析中' })

    throw Error('流中断')
  })

  const { runJdVariantParse } = createStructuredRequests(stream, () => '')
  const { signal } = new AbortController()
  const update = vi.fn()

  await expect(
    runJdVariantParse('编写验收用例', update, {
      throttleMs: 18,
      signal,
    }),
  ).rejects.toThrow('流中断')

  expect(stream).toHaveBeenCalledOnce()

  const [request, sendUpdate, options] = stream.mock.calls[0]

  expect(request.messages.at(-1)?.content).toContain('编写验收用例')
  expect(sendUpdate).toBe(update)
  expect(update).toHaveBeenCalledWith({ reasoning: '分析中' })

  expect(options).toEqual({
    throttleMs: 18,
    requireComplete: true,
    signal,
  })
})
