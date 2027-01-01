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

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: { getState: () => ({ userId: getCurrentUser()?.id }) },
}))

const request = vi.fn()

const input = (i = 0) =>
  JSON.parse(
    typeof request.mock.calls[i][1].body === 'string'
      ? request.mock.calls[i][1].body
      : request.mock.calls[i][1].body.get('input'),
  )

const options = {
  target: 'create' as const,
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

  getCurrentUser.mockReturnValue({ id: 'u' })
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

it('空列表和未登录都不发请求', async () => {
  expect(await readExperienceSourceMetadata([])).toEqual({
    items: [],
    missingIds: [],
  })

  expect(getCurrentUser).not.toHaveBeenCalled()
  getCurrentUser.mockReturnValueOnce(null)

  await expect(readExperienceSourceMetadata(['bad'])).rejects.toMatchObject({
    code: 'unauthorized',
  })

  getSession.mockResolvedValueOnce({ data: { session: null } })

  await expect(
    api.readExperienceSource({ sourceId: 's' }),
  ).rejects.toMatchObject({
    code: 'unauthorized',
  })

  expect(query.select).not.toHaveBeenCalled()
  expect(request).not.toHaveBeenCalled()
})

it('非法编号导致查询失败，不误报为资料已删除', async () => {
  query.error = Object.assign(new Error(), { code: '22P02' })

  await expect(readExperienceSourceMetadata(['bad'])).rejects.toMatchObject({
    code: 'unavailable',
  })
})

it('原件按字节上传一次，断线保留操作号供重试，不额外回查', async () => {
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

  expect(await request.mock.calls[0][1].body.get('file').text()).toBe('原件')
  request.mockRejectedValueOnce(new Error('offline'))

  await expect(
    saveExperienceSource({ ...options, file }),
  ).rejects.toMatchObject({ outcome: 'unknown' })

  expect(request).toHaveBeenCalledTimes(2)
  expect(input(1).operationId).toBe('op')
  expect(read).not.toHaveBeenCalled()
})

it('结果仍未知时保留错误分类，明确拒绝的写入不回查', async () => {
  request.mockResolvedValueOnce(new Response('oops', { status: 500 }))

  await expect(saveExperienceSource(options)).rejects.toMatchObject({
    code: 'unavailable',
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

  expect(request).toHaveBeenCalledTimes(2)
})

it('不接受其他会话的资料作为保存结果', async () => {
  request.mockResolvedValueOnce(
    Response.json({
      source: { id: 's', conversationId: 'c' },
      versionId: 'v',
    }),
  )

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

    ['rename', () => api.renameExperienceSource('s', '私有关键词', '原名')],
    ['relations', () => api.getExperienceRelations(target)],
    [
      'set-relations',
      () =>
        api.setExperienceRelations({
          ...target,
          changes: [{ sourceId: 's', versionId: 'v' }],
        }),
    ],
    ['delete-archive', () => api.deleteExperienceSource('s', 'revision')],
    [
      'remove-confirmed-conversation',
      () => api.deleteConversationExperienceSources('c'),
    ],
  ] as const

  request.mockResolvedValueOnce(new Response('原件'))
  expect(await (await api.downloadExperienceSource(source)).text()).toBe('原件')

  expect(request.mock.calls[0][1].headers['Content-Type']).toBe(
    'application/json',
  )

  expect(input()).toEqual({ action: 'download', ...source })

  for (const [action, run] of actions) {
    request.mockResolvedValueOnce(
      Response.json(
        action === 'rename'
          ? { id: 's', name: '私有关键词' }
          : { deleted: true, sourceId: 's' },
      ),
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

  await expect(
    api.readExperienceSource({ sourceId: 's' }),
  ).rejects.toMatchObject({
    name: 'AbortError',
  })

  request.mockResolvedValueOnce(new Response('bad json'))

  await expect(
    api.readExperienceSource({ sourceId: 's' }),
  ).rejects.toMatchObject({
    code: 'network',
    outcome: 'unknown',
  })
})

const relationTarget = { target: 'resume' as const, targetId: 'cv' }

const changes = [
  { sourceId: 'first', versionId: 'a2' },
  { sourceId: 'second', versionId: null },
]

it('改名和勾选资料请求断线，直接显示失败并保留重试机会', async () => {
  request.mockRejectedValue(Error('断线'))

  await expect(
    api.setExperienceRelations({ ...relationTarget, changes }),
  ).rejects.toMatchObject({ code: 'network' })

  await expect(
    api.renameExperienceSource('s', '新名', '原名'),
  ).rejects.toMatchObject({ code: 'network' })

  expect(request).toHaveBeenCalledTimes(2)
  expect(input(0)).toMatchObject({ action: 'set-relations', changes })

  expect(input(1)).toMatchObject({
    action: 'rename',
    sourceId: 's',
    expectedName: '原名',
  })
})

it('改名冲突提示刷新，删除回执指向其他资料时保留未确认状态', async () => {
  request
    .mockResolvedValueOnce(
      Response.json({ code: 'source_name_conflict' }, { status: 409 }),
    )
    .mockResolvedValueOnce(Response.json({ id: 'other', name: '新名' }))
    .mockResolvedValueOnce(Response.json({ deleted: true, sourceId: 'other' }))

  await expect(
    api.renameExperienceSource('s', '新名', '原名'),
  ).rejects.toMatchObject({
    code: 'source_name_conflict',
    outcome: 'rejected',
  })

  await expect(
    api.renameExperienceSource('s', '新名', '原名'),
  ).rejects.toMatchObject({ outcome: 'unknown' })

  await expect(api.deleteExperienceSource('s', 'rev')).rejects.toMatchObject({
    code: 'removal_unknown',
    outcome: 'unknown',
  })

  expect(input(2)).toEqual({
    action: 'delete-archive',
    sourceId: 's',
    versionId: 'rev',
  })

  expect(request).toHaveBeenCalledTimes(3)
})

it('响应体读取时中断会直接上报取消，上传断线时保持结果未知', async () => {
  request.mockResolvedValueOnce({
    ok: true,
    json: async () => {
      throw new DOMException('中断', 'AbortError')
    },
  })

  await expect(
    api.readExperienceSource({ sourceId: 's' }),
  ).rejects.toMatchObject({
    name: 'AbortError',
  })

  request.mockRejectedValueOnce(new Error('断开'))

  await expect(saveExperienceSource(options)).rejects.toMatchObject({
    outcome: 'unknown',
  })

  expect(request).toHaveBeenCalledTimes(2)
})
