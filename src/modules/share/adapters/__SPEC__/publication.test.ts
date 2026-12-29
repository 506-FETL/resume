import user, { type SupabaseUser } from '@/modules/identity/store'
import { afterEach, expect, it, vi } from 'vitest'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import {
  db,
  result,
  resolveRequest,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { createShareRequests } from '@/modules/share/store/data/requests'
import {
  created,
  frozen,
  context,
  creationPorts,
  historyInput,
} from '../../application/__SPEC__/fixtures'
import { bindReleaseCreation } from '../../application/create-release'
import { changeShareLink } from '../../application/manage-link'
import { insertShareRelease } from '../supabase/create-release'
import {
  publishResumeShareRelease,
  toPublishError,
} from '../supabase/release-publication'
import {
  archiveResumeShare,
  deleteResumeShare,
  updateResumeShareSettings,
  setResumeShareActive,
} from '../supabase/owner-actions'
import {
  SharePasswordRequired,
  ShareSettingsConflict,
  ShareChangeUnconfirmed,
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
  settings_revision: created.settings_revision + 1,
  version_id: 8,
  version: { id: 8, document_revision: 1 },
  user_id: created.user_id,
  current_release: release,
  current_release_id: 'batch',
}

afterEach(() => {
  user.getState().setCurrentUser(null)
  vi.unstubAllGlobals()
})

it('相同请求只发一次，退登后同链接的新版本不能拿到旧发布结果', async () => {
  const pending = deferred<{ data: typeof receipt }>()
  const requests = createShareRequests()
  const capture = () => requests.capture(() => 'owner')

  const publish = (target = frozen) =>
    publishResumeShareRelease(created, target, capture())

  resolveRequest.mockReturnValueOnce(pending.promise)

  const first = publish()

  expect(publish({ ...frozen })).toBe(first)

  await expect(publish({ ...frozen, displayName: '不同内容' })).rejects.toThrow(
    '其他发布',
  )

  await expect(publish({ ...frozen, documentRevision: 2 })).rejects.toThrow(
    '其他发布',
  )

  user.getState().setCurrentUser({ id: 'other' } as SupabaseUser)
  requests.clear()
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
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

  expect(db.rpc).toHaveBeenLastCalledWith(
    'publish_share_revision',
    expect.objectContaining({
      p_share_id: created.id,
      p_expected_revision: created.settings_revision,
    }),
  )
})

it('更新分享时原稿版本已变化，提示重新发布并刷新分享状态', async () => {
  resolveRequest.mockReturnValueOnce({ error: { code: 'P0409' } })

  const publish = publishResumeShareRelease(created, frozen, context())

  await expect(publish).rejects.toBeInstanceOf(ShareSettingsConflict)
  await expect(publish).rejects.toThrow('版本已变化')
  expect(db.from).not.toHaveBeenCalled()
})

it('缺失回执不查询，读回的批次、目标、账户、修订不符均不报告成功', async () => {
  const publish = () => publishResumeShareRelease(created, frozen, context())

  result([])
  await expect(publish()).rejects.toThrow('有效的分享发布回执')
  expect(db.from).not.toHaveBeenCalled()

  result(receipt)
  result({ ...row, settings_revision: created.settings_revision + 2 })
  await expect(publish()).rejects.toBeInstanceOf(ShareSettingsConflict)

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

it('发布连接中断、服务端异常均保留待核实状态，不删除可能已生效的链接', async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error('网络中断'))
    .mockResolvedValueOnce(new Response('', { status: 503 }))

  const ports = creationPorts()

  const createResumeShareRelease = bindReleaseCreation({
    ...ports,
    insert: insertShareRelease,
  })

  vi.stubGlobal('fetch', fetch)

  for (let attempt = 0; attempt < 2; attempt++) {
    await expect(
      createResumeShareRelease(
        'resume',
        historyInput,
        { password: '密码' },
        context(),
      ),
    ).rejects.toMatchObject({
      phase: 'insert-unknown',
    })
  }

  expect(ports.acknowledge).not.toHaveBeenCalled()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(db.rpc).not.toHaveBeenCalled()
})

it('取令牌期间切换账户，密码不发往旧链接', async () => {
  const requests = createShareRequests()
  const { assertCurrent } = requests.capture(() => 'owner')
  const fetch = vi.fn()

  vi.stubGlobal('fetch', fetch)

  const pending = updateResumeShareSettings(
    'share',
    {
      expectedRevision: 0,
      changes: { password: '密码' },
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
  result(null, { code: 'PS401' })

  await expect(setResumeShareActive(id, true, 3)).rejects.toBeInstanceOf(
    SharePasswordRequired,
  )

  expect(db.rpc).toHaveBeenCalledWith('change_share_state', {
    p_share_id: id,
    p_operation_id: null,
    p_action: 'enable',
    p_expected_revision: 3,
    p_require_password: true,
  })

  expect(values.size).toBe(1)

  result({ has_password: true, is_active: true, settings_revision: 4 })
  await setResumeShareActive(id, true, 3)
  expect(values.size).toBe(0)

  result({ has_password: false, is_active: true, settings_revision: 2 })
  await setResumeShareActive('public-link', true, 1)

  expect(db.rpc).toHaveBeenLastCalledWith(
    'change_share_state',
    expect.objectContaining({
      p_share_id: 'public-link',
      p_require_password: false,
    }),
  )
})

it('旧待设密意图只在同一链接已停用并由服务端接管后移除，后续启用仍受服务端保护', async () => {
  const id = 'legacy'
  const values = new Map([['resume-share:password-required:' + id, '1']])

  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  })

  const receipt = {
    id,
    password_pending: true,
    is_active: false,
    settings_revision: 4,
  }

  result({ ...receipt, id: 'other' })

  await expect(setResumeShareActive(id, true, 3)).rejects.toBeInstanceOf(
    ShareChangeUnconfirmed,
  )

  expect(values.size).toBe(1)
  result(receipt)

  await expect(setResumeShareActive(id, true, 3)).rejects.toBeInstanceOf(
    SharePasswordRequired,
  )

  expect(values.size).toBe(0)
  result(null, { code: 'PS401' })

  await expect(setResumeShareActive(id, true, 4)).rejects.toBeInstanceOf(
    SharePasswordRequired,
  )

  expect(db.rpc).toHaveBeenLastCalledWith(
    'change_share_state',
    expect.objectContaining({ p_require_password: false }),
  )
})

const settingsRow = {
  settings_revision: row.settings_revision,
  label: created.label,
  expires_at: created.expires_at,
  show_phone: created.showPhone,
  show_email: created.showEmail,
  allow_comments: created.allowComments,
  has_password: false,
  is_active: true,
  updated_at: created.updated_at,
}

it('设置事务未确认密码时保留旧标记，确认后直接使用返回值', async () => {
  const key = 'resume-share:password-required:' + created.id
  const values = new Map([[key, '1']])

  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  })

  const fetch = vi.fn()

  vi.stubGlobal('fetch', fetch)

  const scope = context()

  const ports = {
    archiveResumeShare,
    deleteResumeShare,
    setResumeShareActive,
    updateResumeShareSettings,
  }

  const save = () =>
    changeShareLink(ports, scope, scope.journal, created, {
      kind: 'settings',
      settings: {
        label: created.label,
        expiresAt: created.expires_at,
        password: '密码',
        allowComments: created.allowComments,
      },
    })

  fetch.mockResolvedValueOnce(
    Response.json({ ok: true, settings: settingsRow }),
  )

  await expect(save()).rejects.toBeInstanceOf(ShareChangeUnconfirmed)
  expect(values.has(key)).toBe(true)

  fetch.mockResolvedValueOnce(
    Response.json({
      ok: true,
      settings: { ...settingsRow, has_password: true },
    }),
  )

  await expect(save()).resolves.toMatchObject({
    has_password: true,
    settings_revision: row.settings_revision,
  })

  expect(values.has(key)).toBe(false)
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

  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(Error('网络中断')))

  await expect(
    create(
      'resume',
      historyInput,
      { password: '本次设置' },
      { ...context(), journal: requests.journal },
    ),
  ).rejects.toMatchObject({ phase: 'insert-unknown' })

  const target = {
    ownerId: 'owner',
    resumeId: 'resume',
    kind: 'history' as const,
    versionId: frozen.versionId,
  }

  expect(requests.journal.find(target)?.receipt).toMatchObject({
    phase: 'insert-unknown',
    operationId: expect.any(String),
  })

  expect(values.size).toBe(0)
  requests.clear()
  expect(requests.journal.find(target)).toBeUndefined()
  result(null, { code: 'PS401', message: '另一种语言' })

  await expect(setResumeShareActive('missed', true, 0)).rejects.toBeInstanceOf(
    SharePasswordRequired,
  )

  expect(ports.acknowledge).not.toHaveBeenCalled()
  result({ is_active: true, has_password: false, settings_revision: 1 })

  await expect(setResumeShareActive('regular', true, 0)).resolves.toMatchObject(
    {
      is_active: true,
    },
  )
})

it('设置接口按稳定错误码提示先设密，其他冲突仍按更新失败处理', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ error: 'password_required' }, { status: 409 }),
      )
      .mockResolvedValueOnce(
        Response.json({ error: 'share_settings_conflict' }, { status: 409 }),
      )
      .mockResolvedValueOnce(new Response('other', { status: 409 })),
  )

  const settings = { expectedRevision: 3, changes: { allowComments: true } }

  await expect(
    updateResumeShareSettings('pending', settings),
  ).rejects.toBeInstanceOf(SharePasswordRequired)

  await expect(
    updateResumeShareSettings('pending', settings),
  ).rejects.toBeInstanceOf(ShareSettingsConflict)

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

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(new Response(null, { status })),
    )

    resolveRequest.mockReturnValueOnce(response)

    const create = bindReleaseCreation({
      ...creationPorts(),
      insert: insertShareRelease,
    })

    await expect(
      create('resume', historyInput, {}, context()),
    ).rejects.toMatchObject({
      phase: 'insert-unknown',
      cause: expect.any(SharePublishTimeout),
    })

    await expect(
      publishResumeShareRelease(created, frozen, context()),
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
      .mockResolvedValueOnce(
        Response.json({
          ok: true,
          settings: { ...settingsRow, settings_revision: 3 },
        }),
      )
      .mockResolvedValueOnce(new Response('fail', { status: 500 }))
      .mockResolvedValueOnce(
        Response.json({
          ok: true,
          settings: { ...settingsRow, settings_revision: 4 },
        }),
      ),
  )

  const settings = { expectedRevision: 2, changes: { allowComments: false } }

  await expect(updateResumeShareSettings(id, settings)).resolves.toMatchObject({
    settings_revision: 3,
  })

  expect(values.size).toBe(1)

  const remove = () =>
    updateResumeShareSettings(id, {
      expectedRevision: 3,
      changes: { password: null },
    })

  await expect(remove()).rejects.toBeInstanceOf(ShareChangeUnconfirmed)
  expect(values.size).toBe(1)
  await expect(remove()).resolves.toMatchObject({ settings_revision: 4 })
  expect(values.size).toBe(0)
  result({ is_active: true, has_password: false, settings_revision: 5 })
  await setResumeShareActive(id, true, 4)

  expect(db.rpc).toHaveBeenLastCalledWith(
    'change_share_state',
    expect.objectContaining({
      p_action: 'enable',
      p_expected_revision: 4,
      p_require_password: false,
    }),
  )
})
