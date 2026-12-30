import { expect, test, vi, beforeEach } from 'vitest'
import type { ContextMessage } from '@/modules/assistant/contracts/model-messages'
import { createConversationReader } from '../conversation-context'
import { createStepContextCompactor } from '../step-context'
import {
  recordContextUsage,
  estimateContextTokens,
  getContextCalibration,
  createContextTokenCounter,
  contextNeedsCompaction,
  contextFitsRequest,
} from '../context-budget'
import { summarizeContext } from '../compact-context'
import { relation, message } from '../../__SPEC__/messages'

const io = vi.hoisted(() => ({
  page: vi.fn(),
  request: vi.fn(),
  read: vi.fn(),
  save: vi.fn(),
  sources: vi.fn(),
}))

const { readConversationSources, prepareConversationContext } =
  createConversationReader({
    now: () => 1,
    resolveActiveResumeId: () => 'default',
    isOfflineResumeId: (id) => id === 'offline',
    getExperienceRelations: io.sources,
    listMessages: io.page,
    readContextCheckpoint: io.read,
    saveContextCheckpoint: io.save,
    request: io.request,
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

const models = (count: number): ContextMessage[] => [
  { role: 'system', content: 'system' },
  ...Array.from({ length: count }, (_, i) => ({
    role: 'assistant' as const,
    content: '答复' + i,
  })),
  { role: 'user', content: '本轮' },
]

const options = { sources: [relation], resumeId: 'resume' }

beforeEach(() => {
  vi.resetAllMocks()
  io.read.mockResolvedValue(null)
  io.save.mockResolvedValue(undefined)
  io.page.mockResolvedValue({ messages: history(6), hasMore: false })

  io.request.mockImplementation(async () =>
    Response.json({ choices: [{ message: { content: ' 摘要 ' } }] }),
  )
})

test('简历和会话关联按资料标识去重，优先当前会话版本，离线简历无需读云端', async () => {
  io.sources
    .mockResolvedValueOnce([relation])
    .mockResolvedValueOnce([{ ...relation, versionId: 'older' }])
    .mockResolvedValueOnce([])

  expect(await readConversationSources('c', signal)).toEqual([relation])

  expect(io.sources).toHaveBeenCalledWith({
    target: 'resume',
    targetId: 'default',
    signal,
  })

  expect(
    await readConversationSources('c', signal, { resumeId: 'offline' }),
  ).toEqual([])

  expect(io.sources).toHaveBeenCalledTimes(3)
})

test('分页拼回历史，以完整轮次保存摘要，只有目标及资料指纹一致才复用', async () => {
  const all = history(6)

  io.page
    .mockResolvedValueOnce({ messages: all.slice(4), hasMore: true })
    .mockResolvedValueOnce({ messages: all.slice(0, 4), hasMore: false })

  const onCompaction = vi.fn()

  const result = await prepareConversationContext('c', signal, {
    ...options,
    forceCompaction: true,
    onCompaction,
  })

  expect(io.page.mock.calls[1][1].before).toEqual(all[4])

  expect(result).toMatchObject({
    messages: all.slice(4),
    summary: '摘要',
    compactedMessageCount: 4,
  })

  expect(onCompaction.mock.calls.map(([event]) => event.phase)).toEqual([
    'start',
    'complete',
  ])

  const [boundary, summary, fingerprint] = io.save.mock.calls[0]

  expect(boundary).toEqual(all[3])

  io.read.mockResolvedValue({
    source_fingerprint: fingerprint,
    summary,
    boundary_message_id: boundary.id,
    boundary_created_at: boundary.createdAt,
  })

  await prepareConversationContext('c', signal, options)

  expect(io.page.mock.calls.at(-1)?.[1].after).toEqual({
    id: '3',
    createdAt: boundary.createdAt,
  })

  await prepareConversationContext('c', signal, {
    ...options,
    resumeId: 'changed',
  })

  expect(io.page.mock.calls.at(-1)?.[1].after).toBeUndefined()
})

test('摘要缓存读写失败时本轮仍能使用新摘要继续对话', async () => {
  io.read.mockRejectedValueOnce(Error('读取失败'))
  io.save.mockRejectedValueOnce(Error('写入失败'))

  const result = await prepareConversationContext('c', signal, {
    ...options,
    forceCompaction: true,
  })

  expect(result.summary).toBe('摘要')
  expect(result.messages).toEqual(history(6).slice(4))
  expect(result.compactionFailed).toBe(false)
})

test('历史回溯不覆盖当前会话的检查点', async () => {
  await prepareConversationContext('c', signal, {
    ...options,
    before: history(1)[0],
    forceCompaction: true,
  })

  expect(io.request).toHaveBeenCalledOnce()
  expect(io.read).not.toHaveBeenCalled()
  expect(io.save).not.toHaveBeenCalled()
})

test('自动压缩失败仅在原请求仍可处理时回退，强制压缩的失败向上抛出', async () => {
  io.page.mockResolvedValue({ messages: history(40), hasMore: false })
  io.request.mockRejectedValue(Error('网络错误'))

  const onCompaction = vi.fn()

  const result = await prepareConversationContext('c', signal, {
    ...options,
    onCompaction,
  })

  expect(result).toMatchObject({
    compactionFailed: true,
    compactedMessageCount: 0,
  })

  expect(onCompaction).toHaveBeenLastCalledWith(
    expect.objectContaining({ phase: 'failed', fallback: true }),
  )

  await expect(
    prepareConversationContext('c', signal, {
      ...options,
      forceCompaction: true,
    }),
  ).rejects.toThrow('网络错误')

  expect(io.save).not.toHaveBeenCalled()
})

test('过长的单轮和已取消请求不进入模型', async () => {
  io.page.mockResolvedValueOnce({
    messages: [
      message('1', [{ type: 'text', text: '长'.repeat(60000) }], 'user'),
    ],
    hasMore: false,
  })

  await expect(
    prepareConversationContext('c', signal, options),
  ).rejects.toThrow(/范围/)

  await expect(
    prepareConversationContext('c', AbortSignal.abort(), options),
  ).rejects.toThrow()

  expect(io.request).not.toHaveBeenCalled()
})

test('同一轮的后续工具复用历史摘要，保留系统指令及本轮尾部', async () => {
  const compact = createStepContextCompactor(io.request, signal, () => 1)
  const messages = models(80)
  const first = await compact({ messages })

  expect(first.messages).toEqual([
    messages[0],
    { role: 'user', content: expect.stringContaining('摘要') },
    messages.at(-1),
  ])

  const more: ContextMessage = { role: 'assistant', content: '新答复' }

  expect((await compact({ messages: [...messages, more] })).messages).toEqual([
    ...first.messages,
    more,
  ])

  expect(io.request).toHaveBeenCalledOnce()
})

test('截断的摘要不可用，同一轮停止重复整理，超出硬限制时报错', async () => {
  io.request.mockResolvedValueOnce(
    Response.json({
      choices: [{ finish_reason: 'length', message: { content: '残缺' } }],
    }),
  )

  const compact = createStepContextCompactor(io.request, signal, () => 1)
  const messages = models(80)

  expect(await compact({ messages })).toEqual({ messages })
  expect(await compact({ messages })).toEqual({ messages })
  await expect(compact({ messages: models(115) })).rejects.toThrow(/过长/)

  await expect(
    summarizeContext(
      io.request,
      [{ role: 'user', content: '长'.repeat(90000) }],
      undefined,
      signal,
    ),
  ).rejects.toThrow(/处理范围/)

  expect(io.request).toHaveBeenCalledOnce()
})

test('实测输入只校准相同前缀，忽略非正用量并保留最高校准值', () => {
  const counter = createContextTokenCounter()
  const original = models(1)

  expect(contextNeedsCompaction(original)).toBe(false)
  expect(contextFitsRequest(original)).toBe(true)

  const initial = getContextCalibration()

  recordContextUsage(original, NaN)
  expect(getContextCalibration()).toEqual(initial)
  counter.observe(original, 200)

  const ratio = getContextCalibration().usageRatio

  recordContextUsage(original, 1)
  expect(getContextCalibration().usageRatio).toBe(ratio)

  const tail = models(0)

  expect(counter.estimate([...original, ...tail])).toBe(
    200 + estimateContextTokens(tail),
  )

  expect(counter.estimate(tail, 33)).toBe(estimateContextTokens(tail) + 33)
})
