// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { createCitationLinks } from '@/modules/assistant/contracts/citation'
import { createEvidenceTools } from '../evidence-tools'
import { ExperienceFileTurn } from '../../reading/experience-file-input'
import { toModelMessages } from '../../messages/to-model-messages'
import { source, block, message, call } from '../../__SPEC__/messages'

const mock = vi.hoisted(() => ({
  user: { id: 'a' },
  find: vi.fn(),
  access: vi.fn(),
  search: vi.fn(),
}))

const tool = (name: string, sources = [source]) =>
  createEvidenceTools(
    sources,
    new ExperienceFileTurn('thread', 'q', {
      citationUrl: createCitationLinks(location.href).href,
      readVersion: vi.fn(),
      render: vi.fn(),
    }),
    {
      captureAccount() {
        const ownerId = mock.user.id

        return { ownerId, current: () => mock.user.id === ownerId }
      },
      verifyAccess: mock.access,
      findPreparation: mock.find,
      search: mock.search,
      readContent: vi.fn(),
    },
  ).find((item) => item.name === name)!.execute

const context = {
  target: { ownerId: 'a', resumeId: 'r', conversationId: 'thread' },
}

const read = tool('read_resume_preparation')

beforeEach(() => {
  vi.resetAllMocks()
  mock.user.id = 'a'
})

test('内置参考按目录逐份读取，标明写作方法的适用范围', async () => {
  const listing = (await tool('list_resume_knowledge')({})) as {
    items: { id: string }[]
  }

  expect(listing.items.length).toBeGreaterThan(0)

  const get = tool('read_resume_knowledge')

  for (const { id } of listing.items) {
    await expect(get({ id })).resolves.toMatchObject({
      id,
      content: expect.stringMatching(/\S/),
      scope: expect.stringContaining('写作方法'),
    })
  }

  await expect(get({ id: 'unknown' })).resolves.toHaveProperty('error')
})

test('导入资料按段分页，最后一段与示例保持不同来源', async () => {
  const text = '字'.repeat(16001)

  mock.find.mockResolvedValue({
    sourceText: text,
    evidence: [
      { id: 'sample', kind: 'example', section: 'basics', text: '范例' },
    ],
  })

  const first = (await read({}, context)) as {
    blocks: { start: number; end: number; text: string }[]
    nextOffset: number
    hasMore: boolean
  }

  expect(first.blocks).toHaveLength(8)

  expect(first.blocks[7]).toMatchObject({
    kind: 'user-import',
    start: 14000,
    end: 16000,
    text: text.slice(14000, 16000),
  })

  expect(first.hasMore).toBe(true)

  await expect(
    read({ offset: first.nextOffset }, context),
  ).resolves.toMatchObject({
    hasMore: false,
    nextOffset: 10,
    blocks: [
      { text: '字', start: 16000, end: 16001 },
      { id: 'sample', kind: 'example', text: '范例' },
    ],
  })

  expect(mock.find).toHaveBeenCalledWith('r', 'a')
})

test('未选目标、记录缺失和空记录有不同结果，越界偏移不会触发读取', async () => {
  await expect(read({})).resolves.toMatchObject({ status: 'missing-target' })
  await expect(read({ offset: -1 }, context)).rejects.toThrow()
  expect(mock.access).not.toHaveBeenCalled()
  await expect(read({}, context)).resolves.toMatchObject({ status: 'missing' })
  mock.find.mockResolvedValue({ evidence: [] })

  await expect(read({}, context)).resolves.toMatchObject({
    status: 'empty',
    blocks: [],
  })
})

test('授权后取消、账户在查询中变化时不返回旧原文', async () => {
  const controller = new AbortController()

  mock.access.mockImplementationOnce(() => controller.abort())

  await expect(
    read({}, { ...context, signal: controller.signal }),
  ).rejects.toMatchObject({ name: 'AbortError' })

  expect(mock.find).not.toHaveBeenCalled()

  mock.find.mockImplementationOnce(async () => {
    mock.user.id = 'b'

    return { sourceText: '旧原文', evidence: [] }
  })

  await expect(read({}, context)).rejects.toThrow('账户已切换')
  await expect(read({}, context)).rejects.toThrow('账户已切换')
  expect(mock.find).toHaveBeenCalledOnce()
})

test('检索按 200 个来源分批，总计至多六段，引用指向对应版本和原文块', async () => {
  const refs = Array.from({ length: 201 }, (_, i) => ({
    ...source,
    sourceId: 's' + i,
  }))

  const matches = refs.slice(0, 6).map((ref) => ({ ...ref, block }))

  mock.search.mockResolvedValueOnce({ matches }).mockResolvedValueOnce({
    matches: [{ ...refs[200], block }],
    fileCandidates: [refs[200]],
  })

  const search = tool('search_experience_sources', refs)

  const result = (await search({ query: ' 组件 ' })) as {
    matches: { citationUrl: string }[]
    fileCandidates: unknown[]
  }

  expect(mock.search).toHaveBeenCalledTimes(2)

  expect(mock.search.mock.calls[1][0]).toMatchObject({
    query: '组件',
    sourceIds: ['s200'],
  })

  expect(result.matches).toHaveLength(6)
  expect(result.fileCandidates).toEqual([refs[200]])

  const url = new URL(result.matches[0].citationUrl)

  expect(url.origin).toBe(location.origin)

  expect(Object.fromEntries(url.searchParams)).toEqual({
    sourceId: 's0',
    versionId: source.versionId,
    blockId: block.id,
  })
})

test('无可用资料与检索未命中分别说明，空白词不发请求', async () => {
  const name = 'search_experience_sources'

  await expect(tool(name, [])({ query: '组件' })).resolves.toMatchObject({
    matches: [],
    message: expect.stringContaining('没有可读取'),
  })

  await expect(tool(name)({ query: ' ' })).rejects.toThrow()
  expect(mock.search).not.toHaveBeenCalled()
  mock.search.mockResolvedValue({ matches: [] })

  await expect(tool(name)({ query: '组件' })).resolves.toMatchObject({
    message: expect.stringContaining('无字面匹配'),
  })
})

test('历史资料版本已移除时隐藏原回答，当前文件只保留选择记录，并传递修订反馈', () => {
  const parts = toModelMessages(
    [
      message(
        'q',
        [
          {
            type: 'reference',
            kind: 'experience',
            id: source.sourceId,
            label: '经历',
            versionId: 'old',
          },
          { type: 'reference', kind: 'resume', id: 'r', label: '求职简历' },
          { type: 'revision', proposalId: 'p', feedback: '保留项目日期' },
        ],
        'user',
      ),
      message('a', [
        {
          type: 'citation-evidence',
          sources: [{ ...source, versionId: 'old', file: true }],
        },
        { type: 'text', text: '旧版结论' },
      ]),
      message('b', [
        call('read_experience_source', {
          ...source,
          mode: 'file',
          data: '附件正文',
        }),
        {
          type: 'skill-activity',
          id: 's',
          skillId: 'review',
          version: '1',
          displayName: '检查',
          state: 'ready',
        },
      ]),
    ],
    undefined,
    undefined,
    [source],
  )

  const text = JSON.stringify(parts)

  for (const key of ['旧版结论', '附件正文']) expect(text).not.toContain(key)

  for (const key of [
    '未选用这个版本',
    '保留项目日期',
    '历史文件选择记录',
    'review@1',
  ])
    expect(text).toContain(key)
})

vi.mock('@/modules/experience/flows/sources', () => ({
  useExperienceSourcesStore: { getState: () => ({}) },
}))
