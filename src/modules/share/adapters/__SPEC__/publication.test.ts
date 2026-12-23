import { afterEach, expect, it, vi } from 'vitest'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import {
  db,
  result,
  resolveRequest,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { createShareRequests } from '@/store/share/data/requests'
import {
  created,
  frozen,
  context,
  creationPorts,
} from '../../application/__SPEC__/fixtures'
import { bindReleaseCreation } from '../../application/create-release'
import { insertShareRelease } from '../supabase/create-release'
import {
  publishResumeShareRelease,
  toPublishError,
} from '../supabase/release-publication'
import {
  updateResumeShareSettings,
  setResumeShareActive,
} from '../supabase/owner-actions'
import {
  UnknownActivationResult,
  SharePasswordRequired,
  SharePublishTimeout,
  IncompleteShareCreation,
} from '../../contracts/publication'

const receipt = [{ release_id: 'batch', release_no: 3 }]

const release = {
  id: 'batch',
  release_no: 3,
  source_kind: 'history',
  source_version_no: 2,
  source_version_label: '稳定版',
  source_version_created_at: '2026-05-01',
  source_version_id: 8,
}

const row = {
  id: created.id,
  version_id: 8,
  version: { id: 8, document_revision: 1 },
  user_id: created.user_id,
  current_release: release,
  current_release_id: 'batch',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('相同请求只发一次，退登后同链接的新版本不能拿到旧发布结果', async () => {
  const pending = deferred<{ data: typeof receipt }>()
  const requests = createShareRequests()
  const capture = () => requests.capture(() => 'owner')

  const publish = (target = frozen) =>
    publishResumeShareRelease(created.id, target, capture())

  resolveRequest.mockReturnValueOnce(pending.promise)

  const first = publish()

  expect(publish({ ...frozen })).toBe(first)

  await expect(publish({ ...frozen, displayName: '不同内容' })).rejects.toThrow(
    '其他发布',
  )

  await expect(publish({ ...frozen, documentRevision: 2 })).rejects.toThrow(
    '其他发布',
  )

  requests.clear()
  requests.clear()

  const next = {
    ...frozen,
    versionId: 9,
    source: {
      kind: 'history' as const,
      versionId: 9,
      versionNo: 3,
      versionLabel: '修订版',
      versionCreatedAt: '2026-05-02',
    },
  }

  await expect(publish()).rejects.toThrow('其他发布')
  await expect(publish(next)).rejects.toThrow('其他发布')
  pending.resolve({ data: receipt })
  await expect(first).rejects.toThrow('登录状态已变更')
  expect(db.from).not.toHaveBeenCalled()

  result(receipt)

  result({
    ...row,
    version_id: 9,
    version: { id: 9, document_revision: 1 },
    current_release: { ...release, source_version_no: 3, source_version_id: 9 },
  })

  await expect(publish(next)).resolves.toMatchObject({
    versionId: 9,
    currentReleaseId: 'batch',
  })

  expect(db.rpc.mock.calls.map(([, p]) => p.p_version_id)).toEqual([8, 9])
})

it('缺失回执不查询，读回的批次、目标、账户、修订不符均不报告成功', async () => {
  const publish = () => publishResumeShareRelease(created.id, frozen, context())

  result([])
  await expect(publish()).rejects.toThrow('有效的分享发布回执')
  expect(db.from).not.toHaveBeenCalled()

  for (const changes of [
    { id: 'other' },
    { user_id: 'other' },
    { version: { id: 8, document_revision: 2 } },
    { version: { id: 9 }, version_id: 9 },
    {
      current_release: { ...release, id: 'other' },
      current_release_id: 'other',
    },
    { current_release: { ...release, release_no: 4 } },
    { current_release: { ...release, source_version_id: 9 } },
  ]) {
    result(receipt)
    result({ ...row, ...changes })
    await expect(publish()).rejects.toThrow('发布回执不一致')
  }
})

it('激活连接中断、服务端异常均保留待核实状态，不删除可能已生效的链接', async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error('网络中断'))
    .mockResolvedValueOnce(new Response('', { status: 503 }))

  const ports = creationPorts()

  const createResumeShareRelease = bindReleaseCreation({
    ...ports,
    activate: updateResumeShareSettings,
    insert: insertShareRelease,
  })

  vi.stubGlobal('fetch', fetch)

  for (let attempt = 0; attempt < 2; attempt++) {
    result(created.id)

    await expect(
      createResumeShareRelease(
        'resume',
        frozen,
        { password: '密码' },
        context(),
      ),
    ).rejects.toMatchObject({
      phase: 'activation-unknown',
      cause: expect.any(UnknownActivationResult),
    })
  }

  expect(ports.remove).not.toHaveBeenCalled()

  expect(db.rpc.mock.calls.map(([name]) => name)).toEqual([
    'create_resume_share_release',
    'create_resume_share_release',
  ])
})

it('取令牌期间切换账户，密码不发往旧链接', async () => {
  const requests = createShareRequests()
  const { assertCurrent } = requests.capture(() => 'owner')
  const fetch = vi.fn()

  vi.stubGlobal('fetch', fetch)

  const pending = updateResumeShareSettings(
    'share',
    {
      label: null,
      expiresAt: null,
      password: '密码',
      allowComments: false,
      activate: true,
    },
    assertCurrent,
  )

  requests.clear()
  await expect(pending).rejects.toThrow('登录状态')
  expect(fetch).not.toHaveBeenCalled()
})

it('刷新页面后未完成加密的链接只能在服务器确认有密码时启用，普通停用链接无需密码', async () => {
  const values = new Map<string, string>()

  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })

  const id = 'protected-link'

  values.set('resume-share:password-required:' + id, '1')
  result(null, { code: 'PGRST116' })
  await expect(setResumeShareActive(id, true)).rejects.toThrow('访问密码')
  expect(db.eq).toHaveBeenCalledWith('has_password', true)

  const settings = {
    label: null,
    expiresAt: null,
    password: '密码',
    allowComments: false,
  }

  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('ok')))
  result({ has_password: false })

  await expect(updateResumeShareSettings(id, settings)).rejects.toThrow(
    '访问密码',
  )

  expect(values.size).toBe(1)

  result({ has_password: true })
  await updateResumeShareSettings(id, settings)
  expect(values.size).toBe(0)

  db.eq.mockClear()
  result({ has_password: false, is_active: true })
  await setResumeShareActive('public-link', true)
  expect(db.eq).not.toHaveBeenCalledWith('has_password', true)
})

it('创建需设密链接的回执丢失，刷新后即使没有客户端记录也识别服务端拒绝', async () => {
  const values = new Map<string, string>()

  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })

  const requests = createShareRequests()
  const ports = creationPorts()
  const create = bindReleaseCreation({ ...ports, insert: insertShareRelease })

  resolveRequest.mockRejectedValueOnce(Error('网络中断'))

  await expect(
    create(
      'resume',
      frozen,
      { password: '本次设置' },
      { ...context(), journal: requests.journal },
    ),
  ).rejects.toMatchObject({ phase: 'insert-unknown' })

  expect(requests.journal.needsPassword('missed', 'fixture')).toBe(true)
  expect(values.size).toBe(0)
  requests.clear()
  expect(requests.journal.needsPassword('missed', 'fixture')).toBe(false)
  result(null, { code: 'PS401', message: '另一种语言' })

  await expect(setResumeShareActive('missed', true)).rejects.toBeInstanceOf(
    SharePasswordRequired,
  )

  expect(ports.activate).not.toHaveBeenCalled()
  result({ is_active: true, has_password: false })

  await expect(setResumeShareActive('regular', true)).resolves.toMatchObject({
    is_active: true,
  })
})

it('设置接口按稳定错误码提示先设密，其他冲突仍按更新失败处理', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ error: 'password_required' }, { status: 409 }),
      )
      .mockResolvedValueOnce(new Response('other', { status: 409 })),
  )

  const settings = {
    label: null,
    expiresAt: null,
    password: null,
    allowComments: true,
    activate: true as const,
  }

  await expect(
    updateResumeShareSettings('pending', settings),
  ).rejects.toBeInstanceOf(SharePasswordRequired)

  await expect(updateResumeShareSettings('pending', settings)).rejects.toThrow(
    '更新分享设置失败',
  )
})

it('超时分类与显示语言解耦，普通错误即使包含相同字样也不会误报', () => {
  const timeout = new SharePublishTimeout('request timed out')

  expect(
    new IncompleteShareCreation('insert-unknown', undefined, timeout).message,
  ).toContain('发布超时')

  expect(
    new IncompleteShareCreation('insert-unknown', undefined, Error('发布超时'))
      .message,
  ).not.toContain('发布超时')

  expect(
    toPublishError({ code: 'PGRST003', message: '排队时限已到' }, false),
  ).toBeInstanceOf(SharePublishTimeout)

  expect(
    toPublishError({ message: 'upstream request timeout' }, false),
  ).toBeInstanceOf(SharePublishTimeout)

  expect(toPublishError({ name: 'TimeoutError' }, false)).toBeInstanceOf(
    SharePublishTimeout,
  )

  expect(
    toPublishError({ code: '57014', message: 'cancelled' }, false),
  ).not.toBeInstanceOf(SharePublishTimeout)

  expect(toPublishError(undefined, true)).toBeInstanceOf(SharePublishTimeout)
})

it.each([408, 504])(
  '创建与发布遇到 HTTP %i 时保留未知结果并标记超时',
  async (status) => {
    const response = { status, error: { message: '网络异常' } }

    resolveRequest.mockReturnValueOnce(response).mockReturnValueOnce(response)

    const create = bindReleaseCreation({
      ...creationPorts(),
      insert: insertShareRelease,
    })

    await expect(create('resume', frozen, {}, context())).rejects.toMatchObject(
      {
        phase: 'insert-unknown',
        cause: expect.any(SharePublishTimeout),
      },
    )

    await expect(
      publishResumeShareRelease(created.id, frozen, context()),
    ).rejects.toBeInstanceOf(SharePublishTimeout)
  },
)

it('仅在明确移除已有密码且服务器保存成功之后清理旧标记', async () => {
  const id = 'password-changed'

  const values = new Map<string, string>([
    ['resume-share:password-required:' + id, '1'],
  ])

  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  })

  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('ok'))
      .mockResolvedValueOnce(new Response('fail', { status: 500 }))
      .mockResolvedValueOnce(new Response('ok')),
  )

  const settings = {
    label: null,
    expiresAt: null,
    password: null,
    allowComments: false,
  }

  await updateResumeShareSettings(id, settings)
  expect(values.size).toBe(1)

  const remove = () =>
    updateResumeShareSettings(id, settings, vi.fn(), 'remove-existing')

  await expect(remove()).rejects.toThrow('更新分享设置失败')
  expect(values.size).toBe(1)
  await remove()
  expect(values.size).toBe(0)
  result({ is_active: true, has_password: false })
  await setResumeShareActive(id, true)
  expect(db.eq).not.toHaveBeenCalledWith('has_password', true)
})
