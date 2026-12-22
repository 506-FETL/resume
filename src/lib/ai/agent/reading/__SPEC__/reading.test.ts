// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { ExperienceFileTurn, fileCitationUrl } from '../experience-file-input'
import { FILE_MODEL } from '../../context/context-budget'
import { createExperienceReadTool } from '../experience-read-tool'
import {
  findExperienceBlocks,
  experienceRanges,
  measureReadResult,
  readResultFits,
  experiencePreview,
} from '../experience-read-result'
import {
  createToolReadBudgetTracker,
  DEFAULT_TOOL_READ_BUDGET,
} from '../tool-read-budget'
import { message, source } from '../../__SPEC__/messages'

const { read, original, view, content } = vi.hoisted(() => ({
  read: vi.fn(),
  original: vi.fn(),
  view: vi.fn(),
  content: vi.fn(),
}))

vi.mock('@/store/experience-sources', () => ({
  useExperienceSourcesStore: { getState: () => ({ read, original }) },
}))

vi.mock('@/lib/experience-sources/file-view', () => ({
  isOfficeFileView: () => false,
  renderExperienceFileView: view,
}))

vi.mock('@/lib/experience-sources/read-content', () => ({
  readExperienceContent: content,
}))

const blocks = ['开头', '前端', '开发', '结尾'].map((text, i) => ({
  id: 'block' + i,
  text,
  start: i * 2,
  end: i * 2 + 2,
  page: i + 1,
  citationUrl: 'https://example.invalid/' + i,
}))

function documentOf(rows = blocks) {
  return {
    source,
    version: {
      id: source.versionId,
      blockCount: rows.length,
      textLength: rows.length * 2,
    },
    blocks: rows,
  }
}

const files = () => new ExperienceFileTurn('thread', 'q')
const execute = () => createExperienceReadTool([source], files()).execute
const input = { sourceId: source.sourceId }

const user = message(
  'q',
  [
    {
      type: 'reference',
      kind: 'experience',
      label: source.name,
      id: source.sourceId,
      versionId: source.versionId,
    },
  ],
  'user',
)

beforeEach(() => {
  vi.resetAllMocks()
  read.mockResolvedValue({ version: { fileName: null } })
  content.mockResolvedValue(documentOf())
})

test('连续硬切块跨段匹配并补邻文，有间隔的段落不可拼接', () => {
  const match = findExperienceBlocks(blocks, '前端开发，未知')

  expect(match.hits).toEqual([1, 2])
  expect(match.candidates.map((x) => x.index).sort()).toEqual([0, 1, 2, 3])

  expect(
    findExperienceBlocks(
      blocks.map((b, i) => (i === 2 ? { ...b, start: 5 } : b)),
      '前端开发',
    ).hits,
  ).toEqual([])

  expect(experienceRanges(experiencePreview(blocks).candidates)).toEqual([
    { fromBlock: 1, toBlock: 2, fromPage: 1, toPage: 2 },
    { fromBlock: 4, toBlock: 4, fromPage: 4, toPage: 4 },
  ])
})

test('读取预算同时约束序列化字节数与 token 数，下一轮重新计量', () => {
  const size = measureReadResult(blocks)

  expect(readResultFits(blocks, size)).toBe(true)

  for (const key of ['bytes', 'tokens'] as const)
    expect(readResultFits(blocks, { ...size, [key]: size[key] - 1 })).toBe(
      false,
    )

  const tracker = createToolReadBudgetTracker()

  tracker.start(input)

  const before = tracker.available()

  tracker.consume(blocks)

  expect(tracker.available()).toEqual({
    bytes: before.bytes - size.bytes,
    tokens: before.tokens - size.tokens,
  })

  tracker.consume('中'.repeat(DEFAULT_TOOL_READ_BUDGET.bytes))
  expect(tracker.available()).toEqual({ tokens: 0, bytes: 0 })
  tracker.start(input)
  expect(tracker.available()).toEqual(before)
})

test('全文、指定段落、检索、续读的完整性和游标语义独立', async () => {
  const run = execute()

  expect(await run(input)).toMatchObject({
    mode: 'full',
    complete: true,
    nextOffset: 4,
  })

  expect(await run({ ...input, query: '前端开发' })).toMatchObject({
    mode: 'query',
    totalMatches: 2,
    returnedMatches: 2,
    complete: false,
    hasMore: false,
  })

  expect(await run({ ...input, blockIds: ['block1'] })).toMatchObject({
    mode: 'blocks',
    complete: false,
  })

  expect(content).toHaveBeenLastCalledWith(
    expect.objectContaining({
      ...input,
      versionId: source.versionId,
      blockIds: ['block1'],
    }),
  )

  expect(await run({ ...input, offset: 2 })).toMatchObject({
    mode: 'offset',
    partial: true,
    nextOffset: 4,
    ranges: [{ fromBlock: 3, toBlock: 4 }],
  })

  await expect(run({ ...input, offset: 2, query: '前端' })).rejects.toThrow()
})

test('未授权版本、纯文本页码和预算不足均不可作为完整结果', async () => {
  const run = execute()

  expect(await run({ sourceId: source.versionId })).toHaveProperty('error')
  expect(read).not.toHaveBeenCalled()
  expect(await run({ ...input, page: 1 })).toHaveProperty('error')
  expect(content).not.toHaveBeenCalled()

  for (const args of [
    {},
    { offset: 1 },
    { query: '前端' },
    { blockIds: ['block2'] },
  ])
    expect(
      await run({ ...input, ...args }, { readBudget: { bytes: 1, tokens: 1 } }),
    ).toHaveProperty('error')

  content.mockResolvedValue(
    documentOf(
      Array.from({ length: 100 }, (_, i) => ({
        ...blocks[0],
        id: 'b' + i,
        text: '中'.repeat(100),
      })),
    ),
  )

  expect(
    await run(input, { readBudget: { bytes: 8000, tokens: 5000 } }),
  ).toMatchObject({
    mode: 'preview',
    partial: true,
    complete: false,
    hasMore: true,
  })
})

test('仅将原件和指定页面附到最后一条问题，确认投递后才能引用', async () => {
  const turn = files()

  const payload = {
    messages: [
      { role: 'user', content: '上一条' },
      { role: 'user', content: '本轮' },
    ],
  }

  expect(turn.withFiles(payload)).toBe(payload)

  read.mockResolvedValue({
    version: { fileName: '材料.pdf', fileMime: 'application/pdf' },
  })

  view.mockResolvedValue({
    label: '第二页',
    dataUrl: 'data:image/png;base64,AA==',
  })

  await turn.attachExplicit(user, [source], new AbortController().signal)
  await turn.select(source, { page: 2 })
  await turn.select(source, { page: 2 })
  expect(original).toHaveBeenCalledTimes(1)
  expect(turn.model).toBe(FILE_MODEL)

  expect(turn.withFiles(payload)).toMatchObject({
    model: FILE_MODEL,
    experienceFiles: {
      conversationId: 'thread',
      userMessageId: 'q',
      sources: [input],
    },
    messages: [
      payload.messages[0],
      {
        role: 'user',
        content: expect.arrayContaining([
          { type: 'text', text: '本轮' },
          expect.objectContaining({ type: 'image_url' }),
        ]),
      },
    ],
  })

  expect(payload.messages[1].content).toBe('本轮')
  expect(turn.evidence()).toEqual([])
  turn.confirmDelivery()

  expect(turn.evidence()).toMatchObject([
    { sources: [{ file: true }, { page: 2 }] },
  ])

  expect(fileCitationUrl(source, { sheet: '一 & 二' })).toContain('sheet=')
  expect(() => turn.withFiles({ messages: [] })).toThrow(/用户问题/)
})

test('取消、附件移除、超出文件上限时终止读取', async () => {
  const turn = files()

  await expect(
    turn.attachExplicit(user, [], new AbortController().signal),
  ).rejects.toThrow(/不可用/)

  await expect(turn.select(source, {}, AbortSignal.abort())).rejects.toThrow()
  expect(read).not.toHaveBeenCalled()
  read.mockResolvedValue({ version: { fileName: '材料.pdf' } })

  for (let i = 0; i < 20; i++)
    await turn.select({ ...source, versionId: String(i) }, {})
  await expect(turn.select(source, {})).rejects.toThrow(/20/)

  expect(await execute()(input)).toMatchObject({
    mode: 'file',
    file: true,
    citationUrl: fileCitationUrl(source),
  })
})
