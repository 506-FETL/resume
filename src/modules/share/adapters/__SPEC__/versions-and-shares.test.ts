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

vi.mock('@/modules/library/adapters/cloud-documents', () => ({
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
  result('s')

  resolveRequest.mockImplementationOnce(() => ({
    data: {
      ...share,
      settings_revision: 0,
      label: null,
      purpose,
      expires_at: null,
      show_phone: true,
      show_email: true,
      allow_comments: purpose === 'review',
      token: rpcCalls('create_resume_share_release_tracked')[0].p_token,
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
  }))

  result(null)
}

it('历史版本不读当前正文，标签回退里程碑，明确拒绝激活后仅撤销本次未激活链接', async () => {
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

  result({ phase: 'none' })
  result(version)
  result('s')
  result({ id: 's' })
  result(null)

  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ error: 'invalid_activation' }, { status: 400 }),
    )

  vi.stubGlobal('fetch', fetch)

  await expect(
    createResumeShareRelease(
      id,
      { ...selectedHistory, getCurrentSource },
      { password: 'sample' },
      context(),
    ),
  ).rejects.toThrow('分享设置不符合要求')

  expect(getCurrentSource).not.toHaveBeenCalled()

  const [creation] = rpcCalls('create_resume_share_release_tracked')

  expect(creation).toMatchObject({
    p_activate: false,
    p_from_freeze: false,
    p_source_version_id: 7,
    p_operation_id: expect.any(String),
  })

  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
    shareId: 's',
    activate: true,
    activationOperationId: creation.p_operation_id,
    expectedRevision: 0,
  })

  expect(rpcCalls('change_share_state')).toEqual([
    {
      p_share_id: 's',
      p_expected_revision: 0,
      p_action: 'cancel_pending',
      p_operation_id: creation.p_operation_id,
      p_require_password: false,
    },
  ])

  expect(rpcCalls('acknowledge_share_creation')).toEqual([
    {
      p_operation_id: creation.p_operation_id,
      p_phase: 'removed',
      p_expected_revision: null,
    },
  ])
})

it('审阅当前稿先核实回执，不冻结历史版本', async () => {
  result({ phase: 'none' })
  result(version)
  replyCreatedLink('review')

  await expect(
    createResumeShareRelease(
      id,
      currentInput,
      { purpose: 'review' },
      context(),
    ),
  ).resolves.toMatchObject({ id: 's', purpose: 'review' })

  expect(rpcCalls('freeze_share_version_tracked')).toEqual([])

  expect(rpcCalls('inspect_share_creation')).toEqual([
    expect.objectContaining({
      p_target_kind: 'current',
      p_owner_id: 'owner',
      p_resume_id: id,
    }),
  ])

  expect(rpcCalls('create_resume_share_release_tracked')).toEqual([
    expect.objectContaining({
      p_from_freeze: false,
      p_source_kind: 'current',
      p_activate: true,
    }),
  ])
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

const frozenRow = {
  ...version,
  resume_id: id,
  user_id: 'owner',
  company_id: job.id,
  status: 'frozen',
}

it('投递分享验证岗位，再冻结已保存正文，使用同一操作号发布与确认', async () => {
  vi.mocked(readJobContext)
    .mockResolvedValueOnce({ ...job, resumeId: 'other' })
    .mockResolvedValueOnce(job)

  const create = () =>
    createResumeShareRelease(id, currentInput, application, context())

  await expect(create()).rejects.toThrow('简历已更换')
  expect(db.rpc).not.toHaveBeenCalled()

  result({ phase: 'none' })

  resolveRequest.mockImplementationOnce(() => ({
    data: {
      ...frozenRow,
      projection_reference_date: rpcCalls('freeze_share_version_tracked')[0]
        .p_projection_reference_date,
    },
  }))

  replyCreatedLink('application')

  expect((await create()).id).toBe('s')
  expect(db.insert).not.toHaveBeenCalled()

  expect(rpcCalls('inspect_share_creation')).toEqual([
    expect.objectContaining({
      p_target_kind: 'freeze',
      p_owner_id: 'owner',
      p_job_id: 'job',
      p_resume_id: id,
    }),
  ])

  const [command] = rpcCalls('freeze_share_version_tracked')

  expect(command).toMatchObject({
    p_version_name: '用于投递公司的版本',
    p_company_id: 'job',
    p_operation_id: expect.any(String),
  })

  expect(rpcCalls('create_resume_share_release_tracked')).toEqual([
    expect.objectContaining({
      p_snapshot: expect.objectContaining({ templateBinding: { id: '历史' } }),
      p_source_kind: 'history',
      p_source_version_id: 7,
      p_activate: true,
      p_operation_id: command.p_operation_id,
      p_from_freeze: true,
    }),
  ])

  expect(rpcCalls('acknowledge_share_creation')).toEqual([
    {
      p_phase: 'published',
      p_operation_id: command.p_operation_id,
      p_expected_revision: 0,
    },
  ])
})

it.each(['none', 'frozen'] as const)(
  '跨日重试先核实冻结回执 %s，沿用原命令或已确认的原稿',
  async (phase) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-15T23:59:59Z'))

    const session = context()

    vi.mocked(readJobContext)
      .mockResolvedValueOnce({ ...job, company: '原公司' })
      .mockResolvedValueOnce({ ...job, company: '新公司' })

    const submit = (operationId?: string) =>
      createResumeShareRelease(
        id,
        currentInput,
        {
          ...application,
          recovery: operationId ? { kind: 'retry', operationId } : undefined,
        },
        session,
      )

    result({ phase: 'none' })
    resolveRequest.mockRejectedValueOnce(new Error('响应丢失'))
    await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })
    expect(session.invalidateVersions).not.toHaveBeenCalled()
    expect(rpcCalls('freeze_share_version_tracked')).toHaveLength(1)

    const [command] = rpcCalls('freeze_share_version_tracked')

    expect(command).toMatchObject({
      p_operation_id: expect.any(String),
      p_snapshot: expect.objectContaining({ text: '已保存' }),
      p_version_name: '用于投递原公司的版本',
      p_projection_reference_date: '2026-12-15',
    })

    vi.setSystemTime(new Date('2026-12-16T00:00:03Z'))

    await saved.withImplementation(
      async () => ({
        text: '次日更新',
        templateBinding: { id: '另一个模板' },
        display_name: '新标题',
      }),
      async () => {
        result(
          phase === 'none'
            ? { phase }
            : {
                phase,
                operationId: command.p_operation_id,
                displayName: '标题',
                versionId: version.id,
                versionNo: version.version_no,
                versionCreatedAt: version.created_at,
                versionLabel: '归档',
              },
        )

        result({ ...frozenRow, projection_reference_date: '2026-12-15' })
        replyCreatedLink('application')

        await expect(submit(command.p_operation_id)).resolves.toMatchObject({
          id: 's',
        })
      },
    )

    expect(saved).toHaveBeenCalledOnce()
    expect(rpcCalls('inspect_share_creation')).toHaveLength(2)

    expect(rpcCalls('freeze_share_version_tracked')).toEqual(
      phase === 'none' ? [command, command] : [command],
    )

    expect(rpcCalls('create_resume_share_release_tracked')).toEqual([
      expect.objectContaining({
        p_operation_id: command.p_operation_id,
        p_display_name: '标题',
        p_source_version_id: 7,
        p_snapshot: expect.objectContaining({
          templateBinding: { id: '历史' },
        }),
      }),
    ])

    expect(db.insert).not.toHaveBeenCalled()
    expect(session.invalidateVersions).toHaveBeenCalledOnce()

    expect(
      session.journal.find({
        ownerId: 'owner',
        resumeId: id,
        jobId: 'job',
        kind: 'freeze',
      }),
    ).toBeUndefined()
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
  result({ id: 's', settings_revision: 5 })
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

  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json({ ok: true, settingsRevision: 6 }))

  vi.stubGlobal('fetch', fetch)

  await expect(
    owner.updateResumeShareSettings('s', {
      expectedRevision: 5,
      changes: { label: null, expiresAt: null, allowComments: true },
    }),
  ).resolves.toBe(6)

  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
    expectedRevision: 5,
    allowComments: true,
  })

  expect(JSON.parse(fetch.mock.calls[0][1].body)).not.toHaveProperty('password')
})

it('分享发布超时会中断底层请求，不继续查询尚未确认的分享记录', async () => {
  vi.useFakeTimers()
  result({ phase: 'none' })
  result(version)

  resolveRequest.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        const signal: AbortSignal = db.abortSignal.mock.calls.at(-1)![0]

        signal.addEventListener('abort', () => reject(new Error('中断')), {
          once: true,
        })
      }),
  )

  const failed = expect(
    createResumeShareRelease(id, selectedHistory, {}, context()),
  ).rejects.toThrow('发布超时')

  await vi.advanceTimersByTimeAsync(15000)
  await failed
  expect(db.abortSignal.mock.calls.at(-1)![0].aborted).toBe(true)

  expect(db.rpc.mock.calls.map(([name]) => name)).toEqual([
    'inspect_share_creation',
    'create_resume_share_release_tracked',
  ])

  expect(db.from).not.toHaveBeenCalledWith('resume_shares')
})
