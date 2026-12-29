import { it, expect, vi, afterEach } from 'vitest'
import {
  db,
  result,
  reject,
  resolveRequest,
} from '../../../../lib/transport/supabase/__SPEC__/query-client'
import * as records from '../supabase/records'
import { readShareManagementPage } from '../supabase/management'
import * as owner from '../supabase/owner-actions'
import { createResumeShareRelease } from '../../flows/publication/create'
import {
  publishResumeShareRelease,
  toPublishError,
} from '../supabase/release-publication'
import {
  getResumeSnapshotById,
  resolveResumeShareRelease,
} from '../../flows/publication/source'
import { context, currentInput } from '../../application/__SPEC__/fixtures'
import { readJobContext } from '@/modules/tracker/flows/job-context'

const { sync, saved } = vi.hoisted(() => ({
  sync: vi.fn(),
  saved: vi.fn(async () => ({
    text: '已保存',
    templateBinding: { id: '精确版本' },
    display_name: '标题',
  })),
}))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  readJobContext: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: {},
}))

vi.mock('@/modules/template/application/runtime/resolve-template', () => ({
  resolveTemplate: async (_src: unknown, binding: unknown) => binding,
}))

vi.mock('@/modules/template/domain/share', () => ({
  parseSharedTemplateDefinition: (v: unknown) => v,
  serializeTemplateForShare: (v: unknown) => v,
}))

vi.mock('@/modules/resume/domain/snapshot', () => ({
  mapSourceToPersistedSnapshot: (value: unknown) => value,
}))

vi.mock('@/modules/review/domain/anchors/document.ts', () => ({
  buildCommentAnchorDocument: (value: { text: string }) => ({
    document: value.text,
    documentHash: value.text,
  }),
}))

vi.mock('@/modules/review/adapters/comments-service', () => ({
  syncOwnerWorkingDocument: sync,
}))

vi.mock('@/modules/resume/library/adapters/cloud-documents', () => ({
  readSavedResumeSource: saved,
}))

const id = crypto.randomUUID()
const scope = context()

const version = {
  id: 7,
  version_no: 3,
  document_revision: 2,
  version_name: '  ',
  milestone_name: '  归档  ',
  projection_reference_date: '2026-05-02',
  created_at: '2026-05-02T10:00:00Z',
  snapshot: { text: '已保存', templateBinding: { id: '历史' } },
}

const release = {
  id: 'r',
  release_no: 3,
  display_name: '名称',
  source_kind: 'current',
}

const share = {
  id: 's',
  settings_revision: 3,
  user_id: 'owner',
  resume_id: id,
  is_active: true,
  has_password: false,
  version_id: 7,
  version: [version],
  current_release_id: 'r',
  current_release: [release],
  show_phone: false,
  allow_comments: true,
}

const currentShare = records.toRecord({ ...share, settings_revision: 2 })

const selectedHistory = {
  selection: { kind: 'history', versionId: version.id },
  displayName: '历史版本',
} as const

const input = {
  resumeId: id,
  displayName: '当前',
  selection: { kind: 'current' as const },
  getCurrentSource: getResumeSnapshotById,
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('当前版本评论正文不一致先补齐，重新读取版本后用已保存的模板发布', async () => {
  result({ ...version, snapshot: { text: '旧' } })
  result(version)
  sync.mockResolvedValueOnce(undefined)

  const current = await resolveResumeShareRelease(input)

  expect(sync).toHaveBeenCalledWith(
    id,
    expect.objectContaining({
      expectedDocumentRevision: 2,
      documentHash: '已保存',
    }),
  )

  expect(current).toMatchObject({
    templateManifest: { id: '精确版本' },
    source: { kind: 'current' },
    versionId: 7,
  })

  result([{ release_id: 'r', release_no: 3 }])
  result(share)

  const pending = publishResumeShareRelease(currentShare, current, scope)

  expect(publishResumeShareRelease(currentShare, current, scope)).toBe(pending)

  expect(await pending).toMatchObject({
    allowComments: true,
    showPhone: false,
    showEmail: true,
    currentReleaseId: 'r',
  })

  expect(db.rpc).toHaveBeenCalledWith(
    'publish_share_revision',
    expect.objectContaining({
      p_expected_revision: 2,
      p_share_id: 's',
      p_expected_document_revision: 2,
      p_document_hash: '已保存',
    }),
  )

  reject('locked', { code: '55P03' })

  await expect(
    publishResumeShareRelease(currentShare, current, scope),
  ).rejects.toThrow('正在发布')
})

it('正文连续变化最多补齐两次，其他失败直接抛出', async () => {
  resolveRequest.mockReturnValue({
    data: { ...version, snapshot: { text: '旧' } },
  })

  await expect(resolveResumeShareRelease(input)).rejects.toThrow('内容正在变化')
  expect(sync).toHaveBeenCalledTimes(2)
  sync.mockRejectedValueOnce(new Error('offline'))
  await expect(resolveResumeShareRelease(input)).rejects.toThrow('offline')
})

function rpcCalls(name: string) {
  return db.rpc.mock.calls
    .filter(([rpc]) => rpc === name)
    .map(([, params]) => params)
}

function replyCreatedLink(purpose: 'review' | 'application') {
  const publish = vi.fn(async (_url: string, init: RequestInit) => {
    const { command, password } = JSON.parse(String(init.body))

    return Response.json({
      record: {
        ...share,
        settings_revision: 0,
        label: null,
        purpose,
        expires_at: null,
        show_phone: true,
        show_email: true,
        allow_comments: purpose === 'review',
        token: command.p_token,
        has_password: Boolean(password),
        current_release:
          purpose === 'application'
            ? [
                {
                  ...release,
                  source_kind: 'history',
                  source_version_no: version.version_no,
                  source_version_id: version.id,
                  source_version_label: '归档',
                  source_version_created_at: version.created_at,
                },
              ]
            : [release],
      },
    })
  })

  vi.stubGlobal('fetch', publish)
  result(null)

  return () => JSON.parse(String(publish.mock.calls[0][1].body))
}

it('历史版本不读当前正文，标签回退里程碑，设置拒绝时没有待清理链接', async () => {
  result(version)

  const getCurrentSource = vi.fn()

  const frozen = await resolveResumeShareRelease({
    ...input,
    ...selectedHistory,
    getCurrentSource,
  })

  expect(frozen).toMatchObject({
    source: { versionLabel: '归档', versionNo: 3, versionId: 7 },
    templateManifest: { id: '历史' },
  })

  result(version)

  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ error: 'invalid_password' }, { status: 400 }),
    )

  vi.stubGlobal('fetch', fetch)

  await expect(
    createResumeShareRelease(
      id,
      { ...selectedHistory, getCurrentSource },
      { password: 'sample' },
      context(),
    ),
  ).rejects.toThrow('未能创建分享')

  expect(getCurrentSource).not.toHaveBeenCalled()

  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
    op: 'create_release',
    ownerId: 'owner',
    password: 'sample',
    command: {
      p_source_kind: 'history',
      p_source_version_id: 7,
      p_source_version_label: '归档',
    },
  })

  expect(db.rpc).not.toHaveBeenCalled()
})

it('审阅当前稿不预检，不冻结历史版本，不回读链接', async () => {
  result(version)

  const request = replyCreatedLink('review')

  await expect(
    createResumeShareRelease(
      id,
      currentInput,
      { purpose: 'review' },
      context(),
    ),
  ).resolves.toMatchObject({ id: 's', purpose: 'review' })

  expect(request()).toMatchObject({
    op: 'create_release',
    password: null,
    command: { p_from_freeze: false, p_source_kind: 'current' },
  })

  expect(db.rpc.mock.calls.map(([name]) => name)).toEqual([
    'acknowledge_share_creation',
  ])

  expect(db.from).not.toHaveBeenCalledWith('resume_shares')
})

const job = {
  id: 'job',
  userId: 'owner',
  company: '公司',
  position: '前端',
  resumeId: id,
  resumeName: null,
  resumeType: null,
}

const application = { purpose: 'application', jobId: job.id } as const

it('投递分享只向 Edge 提交一次，事务冻结已保存正文并设置密码', async () => {
  vi.mocked(readJobContext)
    .mockResolvedValueOnce({ ...job, resumeId: 'other' })
    .mockResolvedValueOnce(job)

  const create = () =>
    createResumeShareRelease(
      id,
      currentInput,
      { ...application, password: 'sample' },
      context(),
    )

  await expect(create()).rejects.toThrow('简历已更换')
  expect(db.rpc).not.toHaveBeenCalled()

  const request = replyCreatedLink('application')

  await expect(create()).resolves.toMatchObject({
    has_password: true,
    versionId: version.id,
  })

  const { command } = request()

  expect(command).toMatchObject({
    p_freeze: {
      versionName: '用于投递公司的版本',
      snapshot: expect.objectContaining({ text: '已保存' }),
    },
    p_job_id: job.id,
    p_source_kind: 'freeze',
    p_template_manifest: { id: '精确版本' },
    p_anchor_document: '已保存',
    p_operation_id: expect.any(String),
  })

  expect(db.rpc.mock.calls).toEqual([
    [
      'acknowledge_share_creation',
      {
        p_operation_id: command.p_operation_id,
        p_phase: 'published',
        p_expected_revision: 0,
      },
    ],
  ])

  expect(db.from).not.toHaveBeenCalledWith('resume_shares')
})

it.each(['frozen', 'published', 'removed'] as const)(
  '事务检测其他设备未确认的 %s 操作时等待明确选择',
  async (phase) => {
    const operationId = crypto.randomUUID()

    const checkpoint = {
      phase,
      operationId,
      displayName: null,
      versionId: 7,
      versionNo: 3,
      versionLabel: '归档',
      versionCreatedAt: version.created_at,
      shareId: crypto.randomUUID(),
      label: null,
      createdAt: version.created_at,
      active: false,
      archivedAt: null,
      expiresAt: null,
      passwordPending: true,
      settingsRevision: 0,
    }

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(Response.json({ checkpoint })),
    )

    result(version)

    await expect(
      createResumeShareRelease(id, selectedHistory, {}, context()),
    ).rejects.toMatchObject({
      phase:
        phase === 'frozen'
          ? 'recovered'
          : phase === 'published'
            ? 'existing'
            : 'removed',
      operationId,
    })

    expect(db.rpc).not.toHaveBeenCalled()
  },
)

it('发布超时取消请求，解除同链接的在途锁', async () => {
  vi.useFakeTimers()
  result(version)

  const current = await resolveResumeShareRelease(input)

  resolveRequest.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        const signal = db.abortSignal.mock.calls[0][0] as AbortSignal

        signal.addEventListener('abort', () => reject(signal.reason))
      }),
  )

  const pending = expect(
    publishResumeShareRelease(currentShare, current, scope),
  ).rejects.toThrow('发布超时')

  await vi.advanceTimersByTimeAsync(15000)
  await pending

  expect(
    toPublishError({ message: 'upstream request timeout' }, false).message,
  ).toContain('发布超时')
})

it('分享列表成功响应缺少设置修订时拒绝整页，重新读取后接受真实的初始修订 0', async () => {
  const query = {
    p_keyword: '',
    p_resume_ids: [],
    p_status: 'all' as const,
    p_page: 1,
  }

  const card = {
    ...share,
    group_title: '投递',
    group_count: 2,
    filtered_total: 2,
  }

  const legacy = { ...card, id: 'second', settings_revision: undefined }

  result([card, legacy])

  await expect(readShareManagementPage(query)).rejects.toThrow(
    '无法核实分享设置的修订',
  )

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith(
    'get_share_management_cards',
    query,
  )

  expect(db.update).not.toHaveBeenCalled()

  result([card, { ...legacy, settings_revision: 0 }])

  expect(await readShareManagementPage(query)).toMatchObject({
    total: 2,
    groups: { [id]: { title: '投递', count: 2 } },
    shares: [
      { id: 's', settings_revision: 3 },
      { id: 'second', settings_revision: 0 },
    ],
  })
})

it('批次、版本和记录一致，归档和停用独立执行，编辑未设置新密码时不传密码', async () => {
  expect(() =>
    records.toRecord({ ...share, current_release_id: 'other' }),
  ).toThrow('批次不一致')

  expect(() => records.toRecord({ ...share, version_id: 9 })).toThrow(
    '缺少有效版本',
  )

  result([share])

  expect(await records.listResumeShares(id)).toMatchObject([
    { versionId: 7, display_name: '名称' },
  ])

  result({ is_active: false, settings_revision: 4 })
  await owner.setResumeShareActive('s', false, 3)

  result({
    id: 's',
    settings_revision: 5,
    is_active: false,
    archived_at: version.created_at,
    updated_at: version.created_at,
  })

  await owner.archiveResumeShare('s', 4)

  expect(rpcCalls('change_share_state')).toEqual([
    expect.objectContaining({
      p_share_id: 's',
      p_action: 'disable',
      p_expected_revision: 3,
    }),
    expect.objectContaining({
      p_share_id: 's',
      p_action: 'archive',
      p_expected_revision: 4,
    }),
  ])

  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      ok: true,
      settings: {
        ...share,
        settings_revision: 6,
        label: null,
        expires_at: null,
        show_email: true,
        updated_at: version.created_at,
      },
    }),
  )

  vi.stubGlobal('fetch', fetch)

  await expect(
    owner.updateResumeShareSettings('s', {
      expectedRevision: 5,
      changes: { label: null, expiresAt: null, allowComments: true },
    }),
  ).resolves.toMatchObject({ settings_revision: 6 })

  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
    expectedRevision: 5,
    allowComments: true,
  })

  expect(JSON.parse(fetch.mock.calls[0][1].body)).not.toHaveProperty('password')
})

it('新建分享设有独立截止时间，超时后不回读或确认', async () => {
  result(version)

  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('aborted', 'TimeoutError'))

  vi.stubGlobal('fetch', fetch)

  await expect(
    createResumeShareRelease(id, selectedHistory, {}, context()),
  ).rejects.toThrow('发布超时')

  expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  expect(db.rpc).not.toHaveBeenCalled()
  expect(db.from).not.toHaveBeenCalledWith('resume_shares')
})
