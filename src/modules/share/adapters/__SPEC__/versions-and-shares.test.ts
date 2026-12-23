import { it, expect, vi, afterEach } from 'vitest'
import {
  db,
  result,
  reject,
  resolveRequest,
} from '../../../../lib/transport/supabase/__SPEC__/query-client'
import { readPublishedTemplate } from '@/composition/share/view'
import * as records from '../supabase/records'
import * as owner from '../supabase/owner-actions'
import { createResumeShareRelease } from '../../../../flows/share/publication/create'
import {
  publishResumeShareRelease,
  toPublishError,
} from '../supabase/release-publication'
import {
  getResumeSnapshotById,
  resolveResumeShareRelease,
} from '../../../../flows/share/publication/source'
import { context } from '../../application/__SPEC__/fixtures'
import { readJobContext } from '@/flows/tracker/job-context'

const { sync, saved } = vi.hoisted(() => ({
  sync: vi.fn(),
  saved: vi.fn(async () => ({
    text: '已保存',
    templateBinding: { id: '精确版本' },
    display_name: '标题',
  })),
}))

vi.mock('@/flows/tracker/job-context', () => ({ readJobContext: vi.fn() }))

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

vi.mock('@/composition/review/working-document', () => ({
  syncOwnerWorkingDocument: sync,
}))

vi.mock('../../../resume/adapters/supabase/get-by-id', () => ({
  getResumeById: saved,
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
  created_at: '2026-05-02',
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

  const pending = publishResumeShareRelease('s', current, scope)

  expect(publishResumeShareRelease('s', current, scope)).toBe(pending)

  expect(await pending).toMatchObject({
    allowComments: true,
    showPhone: false,
    showEmail: true,
    currentReleaseId: 'r',
  })

  expect(db.rpc).toHaveBeenCalledWith(
    'publish_resume_share_release',
    expect.objectContaining({
      p_share_id: 's',
      p_expected_document_revision: 2,
      p_document_hash: '已保存',
    }),
  )

  reject('locked', { code: '55P03' })

  await expect(publishResumeShareRelease('s', current, scope)).rejects.toThrow(
    '正在发布',
  )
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

it('历史版本不读当前正文，历史标签回退里程碑，设置密码失败删除未激活链接', async () => {
  result(version)

  const getCurrentSource = vi.fn()

  const frozen = await resolveResumeShareRelease({
    ...input,
    getCurrentSource,
    selection: { kind: 'history', versionId: 7 },
  })

  expect(getCurrentSource).not.toHaveBeenCalled()

  expect(frozen).toMatchObject({
    source: { versionLabel: '归档', versionNo: 3, versionId: 7 },
    templateManifest: { id: '历史' },
  })

  result('s')
  result(null)

  const fetch = vi
    .fn()
    .mockResolvedValue(new Response('密码不可用', { status: 400 }))

  vi.stubGlobal('fetch', fetch)

  await expect(
    createResumeShareRelease(id, frozen, { password: 'sample' }, context()),
  ).rejects.toThrow('更新分享设置失败')

  expect(db.rpc.mock.calls[0][1]).toMatchObject({
    p_activate: false,
    p_source_version_id: 7,
  })

  expect(db.rpc).toHaveBeenLastCalledWith('delete_resume_share_permanently', {
    p_share_id: 's',
  })

  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
    shareId: 's',
    activate: true,
  })
})

it('投递分享验证岗位，再冻结已保存正文，其他用途不能请求直接冻结', async () => {
  await expect(
    createResumeShareRelease(id, 'saved-current', {}, context()),
  ).rejects.toThrow('只有正式投递')

  const job = {
    id: 'job',
    userId: 'owner',
    company: '公司',
    position: '前端',
    resumeId: 'other',
    resumeName: null,
    resumeType: null,
  }

  vi.mocked(readJobContext)
    .mockResolvedValueOnce(job)
    .mockResolvedValueOnce({ ...job, resumeId: id })

  const create = () =>
    createResumeShareRelease(
      id,
      'saved-current',
      {
        purpose: 'application',
        jobId: 'job',
      },
      context(),
    )

  await expect(create()).rejects.toThrow('简历已更换')

  resolveRequest.mockImplementationOnce(() => ({
    data: {
      ...version,
      resume_id: id,
      user_id: 'owner',
      company_id: 'job',
      status: 'frozen',
      projection_reference_date:
        db.rpc.mock.calls[0][1].p_projection_reference_date,
    },
  }))

  result('s')

  resolveRequest.mockImplementationOnce(() => ({
    data: {
      ...share,
      label: null,
      purpose: 'application',
      show_phone: true,
      show_email: true,
      allow_comments: false,
      expires_at: null,
      token: db.rpc.mock.calls[1][1].p_token,
      current_release: [
        {
          ...release,
          source_kind: 'history',
          source_version_no: 3,
          source_version_id: 7,
          source_version_label: '归档',
          source_version_created_at: version.created_at,
        },
      ],
    },
  }))

  expect((await create()).id).toBe('s')

  expect(db.insert).not.toHaveBeenCalled()

  expect(db.rpc).toHaveBeenNthCalledWith(
    1,
    'freeze_share_version',
    expect.objectContaining({
      p_version_name: '用于投递公司的版本',
      p_company_id: 'job',
      p_operation_id: expect.any(String),
    }),
  )

  expect(db.rpc.mock.calls[1][1]).toMatchObject({
    p_snapshot: expect.objectContaining({ templateBinding: { id: '历史' } }),
    p_source_kind: 'history',
    p_source_version_id: 7,
    p_activate: true,
  })
})

it('冻结成功但未收到回执时，跨午夜改名后仍只发布原操作读回的版本', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-15T23:59:59Z'))
  saved.mockClear()

  const session = context()

  const prepared = {
    id: 'job',
    userId: 'owner',
    company: '原公司',
    position: '前端',
    resumeId: id,
    resumeName: null,
    resumeType: null,
  }

  vi.mocked(readJobContext)
    .mockResolvedValueOnce(prepared)
    .mockResolvedValueOnce({ ...prepared, company: '新公司' })

  const submit = (retryFreezeOperationId?: string) =>
    createResumeShareRelease(
      id,
      'saved-current',
      { purpose: 'application', jobId: 'job', retryFreezeOperationId },
      session,
    )

  resolveRequest.mockRejectedValueOnce(new Error('响应丢失'))
  await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })
  expect(session.invalidateVersions).not.toHaveBeenCalled()
  expect(db.rpc).toHaveBeenCalledOnce()

  const [name, command] = db.rpc.mock.calls[0]

  expect(name).toBe('freeze_share_version')

  expect(command).toMatchObject({
    p_operation_id: expect.any(String),
    p_snapshot: expect.objectContaining({ text: '已保存' }),
    p_version_name: '用于投递原公司的版本',
    p_projection_reference_date: '2026-12-15',
  })

  vi.setSystemTime(new Date('2026-12-16T00:00:03Z'))

  const changed = saved.withImplementation(
    async () => ({
      text: '次日更新',
      templateBinding: { id: '另一个模板' },
      display_name: '新标题',
    }),
    async () => {
      result({
        ...version,
        user_id: 'owner',
        resume_id: id,
        company_id: 'job',
        status: 'frozen',
        projection_reference_date: '2026-12-15',
      })

      result('s')

      resolveRequest.mockImplementationOnce(() => ({
        data: {
          ...share,
          purpose: 'application',
          label: null,
          expires_at: null,
          show_phone: true,
          show_email: true,
          allow_comments: false,
          token: db.rpc.mock.calls[2][1].p_token,
          current_release: [
            {
              ...release,
              source_kind: 'history',
              source_version_id: 7,
              source_version_no: 3,
              source_version_created_at: version.created_at,
              source_version_label: '归档',
            },
          ],
        },
      }))

      await expect(submit(command.p_operation_id)).resolves.toMatchObject({
        id: 's',
      })
    },
  )

  await changed

  expect(saved).toHaveBeenCalledOnce()
  expect(db.rpc.mock.calls[1]).toEqual([name, command])
  expect(db.rpc).toHaveBeenCalledTimes(3)

  expect(db.rpc).toHaveBeenLastCalledWith(
    'create_resume_share_release',
    expect.objectContaining({
      p_display_name: '标题',
      p_source_version_id: 7,
      p_snapshot: expect.objectContaining({ templateBinding: { id: '历史' } }),
    }),
  )

  expect(db.insert).not.toHaveBeenCalled()
  expect(session.invalidateVersions).toHaveBeenCalledOnce()
  expect(session.journal.find(id, 'job', undefined)).toBeUndefined()
})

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
    publishResumeShareRelease('s', current, scope),
  ).rejects.toThrow('发布超时')

  await vi.advanceTimersByTimeAsync(15000)
  await pending

  expect(
    toPublishError({ message: 'upstream request timeout' }, false).message,
  ).toContain('发布超时')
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

  result([{ ...release, share: [share] }])

  expect(await records.listResumeShareReviewReleases(id)).toMatchObject([
    { isCurrent: true },
  ])

  result({ snapshot: version.snapshot, template_manifest: { id: '历史' } })

  expect(
    await records.getResumeShareReleaseForReview('r', readPublishedTemplate),
  ).toMatchObject({
    templateDefinition: { id: '历史' },
  })

  result({ is_active: false })
  await owner.setResumeShareActive('s', false)
  result(null)
  await owner.archiveResumeShare('s')

  expect(db.rpc).toHaveBeenCalledWith('archive_resume_share', {
    p_share_id: 's',
  })

  const fetch = vi.fn().mockResolvedValue(new Response('ok'))

  vi.stubGlobal('fetch', fetch)

  await owner.updateResumeShareSettings('s', {
    label: null,
    expiresAt: null,
    password: undefined,
    allowComments: true,
  })

  expect(JSON.parse(fetch.mock.calls[0][1].body)).not.toHaveProperty('password')
})

it('分享发布超时会中断底层请求，不继续查询尚未确认的分享记录', async () => {
  vi.useFakeTimers()
  result(version)

  const frozen = await resolveResumeShareRelease({
    ...input,
    selection: { kind: 'history', versionId: 7 },
  })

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
    createResumeShareRelease(id, frozen, {}, context()),
  ).rejects.toThrow('发布超时')

  await vi.runAllTimersAsync()
  await failed
  expect(db.abortSignal.mock.calls.at(-1)![0].aborted).toBe(true)
  expect(db.rpc).toHaveBeenCalledOnce()
})
