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
import { publishResumeShareRelease } from '../supabase/release-publication'
import { updateResumeShareSettings } from '../supabase/owner-actions'
import { UnknownActivationResult } from '../../contracts/publication'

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
  const { setResumeShareActive } = await import('../supabase/owner-actions')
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
