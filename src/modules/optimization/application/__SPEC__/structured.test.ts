import { expect, it, vi } from 'vitest'
import type { StreamStructuredJson } from '@/modules/model/contracts/stream'
import { createStructuredRequests } from '../structured'

it('岗位解析通过注入的流能力转发更新与取消，必须收到完整内容', async () => {
  const stream = vi.fn<StreamStructuredJson>(async (_, update) => {
    update?.({ reasoning: '分析中' })

    throw Error('流中断')
  })

  const { runJdVariantParse } = createStructuredRequests(stream, () => '')
  const abortController = new AbortController()
  const update = vi.fn()

  await expect(
    runJdVariantParse('编写验收用例', update, {
      throttleMs: 18,
      abortController,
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
    abortController,
  })
})

it('改写请求由优化域构造提示词，保留选区与岗位输入', async () => {
  const result = { content: '{}', reasoning: '', finishReason: 'stop' }
  const stream = vi.fn<StreamStructuredJson>(async () => result)
  const { runBulletRewrite } = createStructuredRequests(stream, () => '')

  await expect(
    runBulletRewrite({
      action: 'align_jd',
      selectionText: '开发搜索',
      selectionHtml: '<p>开发搜索</p>',
      fieldContext: { sectionKey: 'work_experience', fieldLabel: '工作内容' },
      jdDraft: '负责检索服务',
    }),
  ).resolves.toBe(result)

  const prompt = stream.mock.calls[0][0].messages.at(-1)?.content

  expect(prompt).toContain('<p>开发搜索</p>')
  expect(prompt).toContain('负责检索服务')
  expect(stream.mock.calls[0][2]).toMatchObject({ requireComplete: true })
})
