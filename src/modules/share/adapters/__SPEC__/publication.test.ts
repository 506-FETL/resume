import { afterEach, expect, it, vi } from 'vitest'
import {
  db,
  result,
  resolveRequest,
} from '@/lib/transport/supabase/__SPEC__/query-client'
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

const receipt = (record: unknown) => [
  { release_id: 'batch', release_no: 3, record },
]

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
  show_phone: created.showPhone,
  show_email: created.showEmail,
  allow_comments: created.allowComments,
  has_password: created.has_password,
  settings_revision: created.settings_revision + 1,
  version_id: 8,
  version: { id: 8, document_revision: 1 },
  user_id: created.user_id,
  current_release: release,
  current_release_id: 'batch',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('只向指定链接发布所选版本和预期修订', async () => {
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

  result(
    receipt({
      ...row,
      version_id: 9,
      version: { id: 9, document_revision: 1 },
      current_release: {
        ...release,
        source_version_no: 3,
        source_version_id: 9,
      },
    }),
  )

  await expect(publishResumeShareRelease(created, next)).resolves.toMatchObject(
    {
      versionId: 9,
      currentReleaseId: 'batch',
    },
  )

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

  const publish = publishResumeShareRelease(created, frozen)

  await expect(publish).rejects.toBeInstanceOf(ShareSettingsConflict)
  await expect(publish).rejects.toThrow('版本已变化')
  expect(db.from).not.toHaveBeenCalled()
})

it.each([0, 503])(
  '重新发布时连接中断或服务不可用（%i）须核实结果',
  async (status) => {
    resolveRequest.mockReturnValueOnce({
      status,
      error: { code: '', message: '无法获取回执' },
    })

    await expect(
      publishResumeShareRelease(created, frozen),
    ).rejects.toBeInstanceOf(ShareChangeUnconfirmed)
  },
)

it('发布只取服务端修订，缺少结果或归属不符不报告成功', async () => {
  const publish = () => publishResumeShareRelease(created, frozen)

  result([])
  await expect(publish()).rejects.toBeInstanceOf(ShareChangeUnconfirmed)
  expect(db.from).not.toHaveBeenCalled()

  result(receipt({ ...row, settings_revision: created.settings_revision + 2 }))

  expect((await publish()).settings_revision).toBe(
    created.settings_revision + 2,
  )

  result(receipt({ ...row, user_id: 'other' }))
  await expect(publish()).rejects.toBeInstanceOf(ShareChangeUnconfirmed)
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
    ).rejects.toBeInstanceOf(IncompleteShareCreation)
  }

  expect(fetch).toHaveBeenCalledTimes(2)
  expect(db.rpc).not.toHaveBeenCalled()
})

it('旧设备标记过待设密且仍无密码的链接保持关闭，已设密和普通停用链接可正常启用', async () => {
  const id = 'protected-link'
  const values = new Map([['resume-share:password-required:' + id, '1']])

  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  })

  const disabled = { ...created, id, is_active: false, settings_revision: 3 }

  await expect(setResumeShareActive(disabled, true)).rejects.toBeInstanceOf(
    SharePasswordRequired,
  )

  expect(db.rpc).not.toHaveBeenCalled()
  expect(values.size).toBe(1)
  result({ has_password: true, is_active: true, settings_revision: 4 })
  await setResumeShareActive({ ...disabled, has_password: true }, true)
  expect(values.size).toBe(0)

  result({ has_password: false, is_active: true, settings_revision: 4 })
  await setResumeShareActive({ ...disabled, id: 'public-link' }, true)

  expect(db.rpc).toHaveBeenLastCalledWith('change_share_state', {
    p_share_id: 'public-link',
    p_action: 'enable',
    p_expected_revision: 3,
  })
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

it('清除密码和隐藏联系方式需要实际返回对应状态', async () => {
  const fetch = vi.fn()

  vi.stubGlobal('fetch', fetch)

  for (const changes of [{ password: null }, { showPhone: false }]) {
    fetch.mockResolvedValueOnce(
      Response.json({
        ok: true,
        settings: { ...settingsRow, has_password: true, show_phone: true },
      }),
    )

    await expect(
      updateResumeShareSettings(created.id, {
        expectedRevision: created.settings_revision,
        changes,
      }),
    ).rejects.toBeInstanceOf(ShareChangeUnconfirmed)
  }
})

it('设置事务未确认密码时保留旧标记，确认后直接使用返回值', async () => {
  const key = 'resume-share:password-required:' + created.id
  const values = new Map([[key, '1']])

  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  })

  const fetch = vi.fn()

  vi.stubGlobal('fetch', fetch)

  const ports = {
    archiveResumeShare,
    deleteResumeShare,
    setResumeShareActive,
    updateResumeShareSettings,
  }

  const save = () =>
    changeShareLink(ports, created, {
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

it('建链使用登录令牌，不在请求里传账号，回执丢失后明确提示核实', async () => {
  const ports = creationPorts()
  const create = bindReleaseCreation({ ...ports, insert: insertShareRelease })
  const fetch = vi.fn().mockRejectedValueOnce(Error('网络中断'))

  vi.stubGlobal('fetch', fetch)

  await expect(
    create(
      'resume',
      historyInput,
      { password: '本次设置', operationId: 'draft' },
      context(),
    ),
  ).rejects.toBeInstanceOf(IncompleteShareCreation)

  const request = JSON.parse(fetch.mock.calls[0][1].body)

  expect(request).not.toHaveProperty('ownerId')
  expect(request.command.p_operation_id).toBe('draft')
})

it('设置接口按稳定错误码区分修订冲突与其他失败', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ error: 'share_settings_conflict' }, { status: 409 }),
      )
      .mockResolvedValueOnce(new Response('other', { status: 409 })),
  )

  const settings = { expectedRevision: 3, changes: { allowComments: true } }

  await expect(
    updateResumeShareSettings('pending', settings),
  ).rejects.toBeInstanceOf(ShareSettingsConflict)

  await expect(updateResumeShareSettings('pending', settings)).rejects.toThrow(
    '更新分享设置失败',
  )
})

it('超时分类与显示语言解耦，普通错误即使包含相同字样也不会误报', () => {
  const timeout = new SharePublishTimeout('request timed out')

  expect(new IncompleteShareCreation(timeout).message).toContain('发布超时')

  expect(new IncompleteShareCreation(Error('发布超时')).message).not.toContain(
    '发布超时',
  )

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
      cause: expect.any(SharePublishTimeout),
    })

    await expect(
      publishResumeShareRelease(created, frozen),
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
  await setResumeShareActive({ ...created, id, settings_revision: 4 }, true)

  expect(db.rpc).toHaveBeenLastCalledWith(
    'change_share_state',
    expect.objectContaining({
      p_action: 'enable',
      p_expected_revision: 4,
    }),
  )
})
