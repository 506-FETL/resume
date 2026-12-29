import { saveExperienceSource } from '../../adapters/remote/save'
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import * as api from '../../adapters/remote/api'
import { readExperienceSourceMetadata } from '../../adapters/remote/read-metadata'
import { extractExperienceText } from '../../domain/extract-text'

const { query, getSession, getCurrentUser } = vi.hoisted(() => {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    retry: vi.fn().mockReturnThis(),
    abortSignal: vi.fn(),
    data: [
      {
        id: '',
        conversation_id: 'c',
        current_version_id: 'v',
        updated_at: 'yesterday',
      },
    ],
    error: null as Error | null,
  }

  return { query, getSession: vi.fn(), getCurrentUser: vi.fn() }
})

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { auth: { getSession }, from: () => query },
}))

vi.mock('@/lib/transport/supabase/session', () => ({
  readSessionOwner: getCurrentUser,
}))

const request = vi.fn()
const input = (i = 0) => JSON.parse(request.mock.calls[i][1].body.get('input'))

const options = {
  target: 'create' as const,
  ownerId: 'u',
  operationId: 'op',
  name: '简历',
  extracted: extractExperienceText('经历'),
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', request)

  getSession.mockResolvedValue({
    data: { session: { access_token: 'session', user: { id: 'u' } } },
  })

  getCurrentUser.mockResolvedValue({ id: 'u' })
  query.error = null
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('去重并按账户读取元数据，缺失项独立返回', async () => {
  const one = crypto.randomUUID(),
    two = crypto.randomUUID()

  const signal = new AbortController().signal

  query.data[0].id = one

  expect(
    await readExperienceSourceMetadata([one, two, one], signal),
  ).toMatchObject({
    items: [
      {
        id: one,
        conversationId: 'c',
        currentVersionId: 'v',
        updatedAt: 'yesterday',
      },
    ],
    missingIds: [two],
  })

  expect(query.eq).toHaveBeenCalledWith('owner_id', 'u')
  expect(query.in).toHaveBeenCalledWith('id', [one, two])
  expect(query.abortSignal).toHaveBeenCalledWith(signal)
  query.error = new Error()

  await expect(readExperienceSourceMetadata([two])).rejects.toMatchObject({
    code: 'unavailable',
  })
})

it('空列表无需请求，未登录和非法编号均在请求前拦截', async () => {
  expect(await readExperienceSourceMetadata([])).toEqual({
    items: [],
    missingIds: [],
  })

  expect(getCurrentUser).not.toHaveBeenCalled()
  getCurrentUser.mockResolvedValueOnce(null)

  await expect(readExperienceSourceMetadata(['bad'])).rejects.toMatchObject({
    code: 'unauthorized',
  })

  await expect(readExperienceSourceMetadata(['bad'])).rejects.toMatchObject({
    code: 'invalid_request',
  })

  getSession.mockResolvedValueOnce({ data: { session: null } })

  await expect(api.listExperienceSources()).rejects.toMatchObject({
    code: 'unauthorized',
  })

  expect(query.select).not.toHaveBeenCalled()
  expect(request).not.toHaveBeenCalled()
})

it('原件提交只需一次请求，回执丢失时按操作号回查一次，不在浏览器重新读取文件', async () => {
  const file = new File(['原件'], '原件.txt')
  const read = vi.spyOn(file, 'arrayBuffer')
  const result = { versionId: 'v', source: { id: 's' }, reused: false }

  request.mockResolvedValueOnce(Response.json(result))

  await expect(saveExperienceSource({ ...options, file })).resolves.toEqual(
    result,
  )

  expect(request).toHaveBeenCalledOnce()
  expect(input()).toMatchObject({ action: 'save-archive', operationId: 'op' })
  expect(request.mock.calls[0][1].body.get('file').name).toBe('原件.txt')

  request
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json(result))

  await expect(saveExperienceSource({ ...options, file })).resolves.toEqual(
    result,
  )

  expect(request).toHaveBeenCalledTimes(3)
  expect(input(2)).toEqual({ action: 'operation', operationId: 'op' })
  expect(read).not.toHaveBeenCalled()
})

it('结果仍未知时保留错误分类，明确拒绝的写入不回查', async () => {
  request
    .mockResolvedValueOnce(new Response('oops', { status: 500 }))
    .mockResolvedValueOnce(Response.json(null))

  await expect(saveExperienceSource(options)).rejects.toMatchObject({
    code: 'save_unknown',
    outcome: 'unknown',
  })

  request.mockResolvedValueOnce(
    Response.json(
      { code: 'operation_conflict', error: '操作内容已改变' },
      { status: 409 },
    ),
  )

  await expect(saveExperienceSource(options)).rejects.toMatchObject({
    code: 'operation_conflict',
    outcome: 'rejected',
  })

  expect(request).toHaveBeenCalledTimes(3)
})

it('不接受其他会话的资料作为保存结果', async () => {
  request
    .mockResolvedValueOnce(
      Response.json({
        source: { id: 's', conversationId: 'c' },
        versionId: 'v',
      }),
    )
    .mockResolvedValueOnce(Response.json(null))

  await expect(saveExperienceSource(options)).rejects.toMatchObject({
    code: 'save_unknown',
  })
})

it('原件按版本下载，搜索和关联参数只进请求体，取消与解析失败分别报告', async () => {
  const target = { target: 'resume' as const, targetId: 'cv' }
  const source = { sourceId: 's', versionId: 'v' }

  const actions = [
    [
      'search',
      () =>
        api.searchExperienceSources({ query: '私有关键词', sourceIds: ['s'] }),
    ],
    ['read', () => api.readExperienceSource(source)],
    ['text', () => api.readExperienceSourceText(source)],
    ['metadata', () => api.getExperienceSourceMetadata(['s'])],
    ['rename', () => api.renameExperienceSource('s', '私有关键词', '原名')],
    ['relations', () => api.getExperienceRelations(target)],
    [
      'set-relations',
      () =>
        api.setExperienceRelations({
          ...target,
          changes: [
            { sourceId: 's', expectedVersionId: 'old', versionId: 'v' },
          ],
        }),
    ],
    ['delete-archive', () => api.deleteExperienceSource('u', 's', 'revision')],
    [
      'remove-confirmed-conversation',
      () => api.deleteConversationExperienceSources('c', 'u'),
    ],
  ] as const

  request.mockResolvedValueOnce(new Response('原件'))
  expect(await (await api.downloadExperienceSource(source)).text()).toBe('原件')
  expect(input()).toEqual({ action: 'download', ...source })

  for (const [action, run] of actions) {
    request.mockResolvedValueOnce(
      Response.json({ deleted: true, sourceId: 's' }),
    )

    await run()
    expect(input(request.mock.calls.length - 1).action).toBe(action)
  }

  expect(
    request.mock.calls.every(
      ([url, opts]) =>
        !String(url).includes('私有关键词') && opts.method === 'POST',
    ),
  ).toBe(true)

  request.mockRejectedValueOnce(new DOMException('取消', 'AbortError'))

  await expect(api.listExperienceSources()).rejects.toMatchObject({
    name: 'AbortError',
  })

  request.mockResolvedValueOnce(new Response('bad json'))

  await expect(api.listExperienceSources()).rejects.toMatchObject({
    code: 'network',
    outcome: 'unknown',
  })
})

const relationTarget = { target: 'resume' as const, targetId: 'cv' }

const changes = [
  { sourceId: 'first', expectedVersionId: 'a1', versionId: 'a2' },
  { sourceId: 'second', expectedVersionId: 'b1', versionId: null },
]

it('关联与解除的回执同时丢失，回查全部目标已达成后保留其他窗口新增的资料', async () => {
  const actual = [
    { sourceId: 'first', versionId: 'a2' },
    { sourceId: 'third', versionId: 'c1' },
  ]

  request
    .mockRejectedValueOnce(Error('断线'))
    .mockResolvedValueOnce(Response.json(actual))

  await expect(
    api.setExperienceRelations({ ...relationTarget, changes }),
  ).resolves.toEqual(actual)

  expect(request).toHaveBeenCalledTimes(2)

  expect(input()).toEqual({
    action: 'set-relations',
    ...relationTarget,
    changes,
  })

  expect(input(1)).toEqual({ action: 'relations', ...relationTarget })
})

it.each([
  {
    reason: '解除未生效',
    current: [
      { sourceId: 'first', versionId: 'a2' },
      { sourceId: 'second', versionId: 'b1' },
    ],
  },
  { reason: '版本不同', current: [{ sourceId: 'first', versionId: 'a3' }] },
  { reason: '回查失败', current: null },
])('关联回执丢失且$reason，不误报成功或再次覆盖关联', async ({ current }) => {
  request.mockRejectedValueOnce(Error('断线'))

  if (current) request.mockResolvedValueOnce(Response.json(current))
  else request.mockRejectedValueOnce(Error('读取失败'))

  await expect(
    api.setExperienceRelations({ ...relationTarget, changes }),
  ).rejects.toMatchObject({
    code: 'network',
    outcome: 'unknown',
  })

  expect(request).toHaveBeenCalledTimes(2)
  expect(input(1)).toEqual({ action: 'relations', ...relationTarget })
})

it('来源版本冲突由服务端明确拒绝，不能通过回查把拒绝改成成功', async () => {
  request.mockResolvedValueOnce(
    Response.json(
      { code: 'relation_conflict', error: '关联已变化' },
      { status: 409 },
    ),
  )

  await expect(
    api.setExperienceRelations({ ...relationTarget, changes }),
  ).rejects.toMatchObject({
    code: 'relation_conflict',
    outcome: 'rejected',
  })

  expect(request).toHaveBeenCalledOnce()
})

it('改名超时只核对这份资料的现名，未确认时保留原错误且不重发', async () => {
  const rename = () => api.renameExperienceSource('s', '新名', '原名')
  const source = { id: 's', currentVersionId: 'v2', name: '新名' }

  request
    .mockRejectedValueOnce(Error('回执中断'))
    .mockResolvedValueOnce(Response.json({ source }))
    .mockRejectedValueOnce(Error('回执中断'))
    .mockResolvedValueOnce(
      Response.json({ source: { ...source, name: '另一名称' } }),
    )

  await expect(rename()).resolves.toEqual(source)

  expect(input()).toEqual({
    action: 'rename',
    sourceId: 's',
    newName: '新名',
    expectedName: '原名',
  })

  expect(input(1)).toEqual({ action: 'read', sourceId: 's', limit: 1 })

  await expect(rename()).rejects.toMatchObject({
    code: 'network',
    outcome: 'unknown',
  })

  expect(input(3)).toEqual(input(1))
  expect(request).toHaveBeenCalledTimes(4)
})

it('改名冲突保留当前名称供确认，删除回执指向其他资料时保留未确认状态', async () => {
  request
    .mockResolvedValueOnce(
      Response.json(
        { code: 'source_name_conflict', currentName: '他处更新' },
        { status: 409 },
      ),
    )
    .mockResolvedValueOnce(Response.json({ deleted: true, sourceId: 'other' }))

  await expect(
    api.renameExperienceSource('s', '新名', '原名'),
  ).rejects.toMatchObject({
    code: 'source_name_conflict',
    currentName: '他处更新',
    outcome: 'rejected',
  })

  await expect(
    api.deleteExperienceSource('u', 's', 'rev'),
  ).rejects.toMatchObject({
    code: 'removal_unknown',
    outcome: 'unknown',
  })

  expect(input(1)).toEqual({
    action: 'delete-archive',
    sourceId: 's',
    revision: 'rev',
  })

  expect(request).toHaveBeenCalledTimes(2)
})

it('响应体读取时中断会直接上报取消，上传和回查同时失败时保持结果未知', async () => {
  request.mockResolvedValueOnce({
    ok: true,
    json: async () => {
      throw new DOMException('中断', 'AbortError')
    },
  })

  await expect(api.listExperienceSources()).rejects.toMatchObject({
    name: 'AbortError',
  })

  request
    .mockRejectedValueOnce(new Error('断开'))
    .mockRejectedValueOnce(new Error('仍未恢复'))

  await expect(saveExperienceSource(options)).rejects.toMatchObject({
    outcome: 'unknown',
  })

  expect(request).toHaveBeenCalledTimes(3)
})
