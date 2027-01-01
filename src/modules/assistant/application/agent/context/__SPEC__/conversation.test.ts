import { expect, test, vi, beforeEach } from 'vitest'
import { createConversationReader } from '../conversation-context'
import { relation, message } from '../../__SPEC__/messages'

const io = vi.hoisted(() => ({
  page: vi.fn(),
}))

const prepareConversationContext = createConversationReader({
  listMessages: io.page,
})

const signal = new AbortController().signal

const history = (turns: number) =>
  Array.from({ length: turns * 2 }, (_, i) =>
    message(
      String(i),
      [{ type: 'text', text: '内容' + i }],
      i % 2 ? 'assistant' : 'user',
    ),
  )

const options = { sources: [relation], resumeId: 'resume' }

beforeEach(() => {
  vi.resetAllMocks()
})

test('已取消的请求不读历史', async () => {
  await expect(
    prepareConversationContext('c', AbortSignal.abort(), options),
  ).rejects.toMatchObject({ name: 'AbortError' })

  expect(io.page).not.toHaveBeenCalled()
})

test('超长会话只读一页，从完整提问开始，不读取更早的历史', async () => {
  const messages = history(12).slice(1)

  io.page.mockResolvedValueOnce({ messages, hasMore: true })

  const result = await prepareConversationContext('c', signal, options)

  expect(io.page).toHaveBeenCalledTimes(1)
  expect(result.messages).toEqual(messages.slice(1))
})

test('压缩窗口只淘汰过去的完整轮次，单次过大不提交模型', async () => {
  const messages = history(3)

  messages[0].parts = [{ type: 'text', text: '原文'.repeat(50000) }]
  io.page.mockResolvedValueOnce({ messages, hasMore: false })

  expect(
    (await prepareConversationContext('c', signal, options)).messages,
  ).toEqual(messages.slice(2))

  io.page.mockResolvedValueOnce({
    messages: messages.slice(0, 1),
    hasMore: false,
  })

  await expect(
    prepareConversationContext('c', signal, options),
  ).rejects.toThrow('缩短')
})
