import { afterEach, expect, it, vi } from 'vitest'
import {
  db,
  result,
  reject,
  notify,
  changed,
  user,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { getAllResumesFromUser } from '../catalog/sync'
import { SignOut } from '../../../../identity/adapters/supabase/auth'
import * as ats from '../../../../optimization/adapters/ats'
import * as mutations from '../../history/mutations'
import * as versions from '../../history/queries/versions'
import * as variants from '../variants'
import { fetchVariantTree } from '@/modules/optimization/adapters/lineage-service'
import { buildResumeSnapshot } from '../../../domain/history/build-snapshot'
import * as forms from '../form'
import { deleteOwnedResumes } from '../deletion'
import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
import { DEFAULT_RESUME_APPEARANCE } from '../../../contracts/schema/config/appearance'
import { deletionTarget, versionRow } from '../../history/__SPEC__/fixtures'
import { getShareVersionOption } from '../catalog/share'
import { readShareManagementPage } from '../../../../share/adapters/supabase/management'
import { toReleaseSummary } from '../../../../share/adapters/supabase/records'
import { saveResumeDocument } from '../document'
import { subscribeToResumeConfigUpdates } from '../library-events'
import {
  createCompany,
  deleteCompany,
} from '../../../../tracker/adapters/company/mutations'

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: {},
}))

vi.mock('@/modules/template/application/runtime/resolve-template', () => ({
  resolveTemplate: async () => ({ appearanceDefaults: {} }),
}))

vi.mock('@/store/user', () => ({
  default: {
    subscribe: vi.fn(),
    getState: () => ({ currentUser: { id: 'owner' } }),
  },
}))

const id = crypto.randomUUID()

const templateBinding = {
  source: 'official' as const,
  templateId: 'classic',
  templateVersion: 1,
}

const snapshot = buildResumeSnapshot({
  templateBinding,
  self_evaluation: { content: '旧内容' },
})

const clone = {
  assertCurrent: () => {},
  draftId: 'draft',
  expectedOwner: 'owner',
  parent: { ...snapshot, resume_id: id },
  jdText: '岗位',
  keywords: ['开发'],
}

const draft = {
  draftId: 'draft',
  ownerId: 'owner',
  revision: 'r1',
  parentResumeId: id,
  jdText: clone.jdText,
  snapshot,
}

const plan = {
  keywords: clone.keywords,
  changes: [],
  generatedAt: 'now',
  matchRate: () => 0,
}

const report = { user_id: 'owner', id: 1, resume_id: id }
const deletion = deletionTarget(id)
const original = versionRow(id)

const version = { resume_id: id, snapshot: { text: '快照' } }

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([
  ['加载报告', () => ats.getAtsFromUserId(id)],
  [
    '修改报告',
    () => ats.applyAtsSuggestions(report, []),
    '账号已切换，请重新读取报告',
  ],
  ['创建报告', () => ats.createAtsConfig({ resume_id: id })],
  [
    '修改清单',
    () => ats.setChecklistProgress(report, 'step', true),
    '账号已切换，请重新读取报告',
  ],
  ['创建历史', () => mutations.createResumeHistoryVersion(version)],
  [
    '更新历史',
    () =>
      mutations.updateResumeHistoryVersion(id, original, {
        version_name: '新标签',
      }),
  ],
  [
    '删除历史',
    () => mutations.deleteResumeHistoryVersion(deletion),
    '账号已切换，请重新核对待删除的版本',
  ],
  ['读取快照', () => versions.readVersionSnapshot(1, id)],
  ['版本摘要', () => versions.listResumeHistoryVersionSummaries(id)],
  ['读取谱系', () => fetchVariantTree(id)],
  ['复制草稿', () => variants.cloneResumeAsDraft(clone)],
  ['更改草稿', () => variants.applyVariantChanges(draft, plan, vi.fn())],
  ['草稿失败', () => variants.markVariantFailed(draft, '失败')],
  [
    '丢弃草稿',
    () => variants.deleteDraftVariant({ ...draft, status: 'generating' }),
  ],
] as const)(
  '会话失效时在数据库访问前拒绝%s',
  async (_, request, expected?: string) => {
    db.auth.getSession.mockResolvedValueOnce({ data: { session: null } })
    await expect(request()).rejects.toThrow(expected ?? /用户未登[录陆]/)
    expect(db.from).not.toHaveBeenCalled()
    expect(db.rpc).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  },
)

it('不同账号不能完成上一账号的离线同步或改动草稿状态', async () => {
  const expectedOwner = 'previous'

  await expect(
    forms.uploadOfflineResumeToCloud({}, { display_name: '简历' }, 'default', {
      expectedOwner,
      resumeId: id,
    }),
  ).rejects.toThrow('登录状态已改变')

  await expect(
    variants.cloneResumeAsDraft({ ...clone, expectedOwner }),
  ).rejects.toThrow('登录状态已改变')

  await expect(
    variants.markVariantFailed({ ...draft, ownerId: expectedOwner }, '失败'),
  ).rejects.toThrow('登录状态已改变')

  db.auth.getSession
    .mockResolvedValueOnce(user())
    .mockResolvedValueOnce(user('next'))

  result(null)

  await expect(
    variants.cloneResumeAsDraft({ ...clone, draftId: 'draft' }),
  ).rejects.toThrow('登录状态已改变')

  expect(db.insert).not.toHaveBeenCalled()
  expect(db.update).not.toHaveBeenCalled()
})

it('读谱系及写入草稿失败要传回原错误，不发送记为成功的通知', async () => {
  reject('父节点不可读')

  await expect(fetchVariantTree(id)).rejects.toMatchObject({
    message: '父节点不可读',
  })

  result({ resume_id: id, parent_resume_id: null })
  reject('子节点不可读')

  await expect(fetchVariantTree(id)).rejects.toMatchObject({
    message: '子节点不可读',
  })

  reject('复制失败')

  await expect(variants.cloneResumeAsDraft(clone)).rejects.toMatchObject({
    message: '复制失败',
  })

  reject('改写失败')

  await expect(
    variants.applyVariantChanges(draft, plan, vi.fn()),
  ).rejects.toMatchObject({ message: '改写失败' })

  expect(changed).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it('简历列表与增删失败时保留原错误，拒绝无效云端编号', async () => {
  reject('读取失败')

  await expect(
    getAllResumesFromUser(resolveTemplateBinding),
  ).rejects.toMatchObject({
    message: '读取失败',
  })

  reject('新建失败')

  await expect(
    forms.createNewResume(
      async () => ({
        binding: templateBinding,
        appearance: DEFAULT_RESUME_APPEARANCE,
      }),
      {},
      'default',
      { templateBinding },
    ),
  ).rejects.toMatchObject({ message: '新建失败' })

  await expect(
    deleteOwnedResumes('owner', [{ id: 'local-x', revision: 'r' }]),
  ).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })

  expect(db.delete).not.toHaveBeenCalled()
  reject('删除失败')

  await expect(
    deleteOwnedResumes('owner', [{ id, revision: 'r' }]),
  ).rejects.toMatchObject({
    message: '删除失败',
  })

  expect(changed).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it('权限问题与回执丢失给出不同的保存提示', async () => {
  const save = () =>
    saveResumeDocument(
      id,
      'owner',
      { document_data: 'bytes', metadata: {}, heads: [], document_version: 1 },
      null,
      { config: {} },
    )

  reject('denied', { code: '42501' })
  await expect(save()).rejects.toThrow('当前账号无法保存')
  reject('transport')

  await expect(save()).rejects.toMatchObject({
    message: expect.stringContaining('未能确认'),
    cause: { message: 'transport' },
  })

  expect(changed).not.toHaveBeenCalled()
})

it('删除历史版本确实成功后才向当前窗口广播', async () => {
  const dispatchEvent = vi.fn()

  vi.stubGlobal('window', { dispatchEvent })
  vi.stubGlobal('BroadcastChannel', undefined)
  reject('更新失败')

  await expect(
    mutations.updateResumeHistoryVersion(id, original, {
      version_name: '修改',
    }),
  ).rejects.toMatchObject({ message: '更新失败' })

  reject('删除失败')

  await expect(
    mutations.deleteResumeHistoryVersion(deletion),
  ).rejects.toMatchObject({
    message: '未能确认版本已删除，请刷新后核对',
  })

  expect(dispatchEvent).not.toHaveBeenCalled()
  result(7)
  await mutations.deleteResumeHistoryVersion(deletion)

  expect(dispatchEvent.mock.calls[0][0]).toMatchObject({
    type: 'resume-history-version-deleted',
    detail: { historyVersionId: 7 },
  })
})

it('分享选项限制为指定账号和简历的冻结版本，缺少批次或分页信息单独报错', async () => {
  result({ id: 7 })
  expect(await getShareVersionOption('owner', id, 7)).toEqual({ id: 7 })

  expect(db.eq.mock.calls).toEqual([
    ['user_id', 'owner'],
    ['resume_id', id],
    ['id', 7],
    ['status', 'frozen'],
  ])

  reject('读取失败')

  await expect(getShareVersionOption('owner', id, 8)).rejects.toMatchObject({
    message: '读取失败',
  })

  expect(() => toReleaseSummary([{ id: 'missing' }])).toThrow(
    '缺少当前发布批次',
  )

  result([{ group_count: 1 }])

  await expect(
    readShareManagementPage({
      p_status: 'all',
      p_keyword: '',
      p_page: 1,
      p_resume_ids: [],
    }),
  ).rejects.toThrow('缺少分页信息')
})

it('岗位记录创建与删除失败不标记工作台刷新', async () => {
  const job = {
    company: '公司',
    position: '开发',
    tracker_company_id: null,
    company_logo: null,
    recruitment_batch: null,
    referred_from_job_id: null,
    location: '杭州',
    salary: null,
    job_url: null,
    resume_id: null,
    archived: false,
    next_action: null,
    next_action_date: null,
    status: 'saved' as const,
    stage_details: [],
    interview_sub_stages: [],
    activities: [],
  }

  reject('创建失败')

  await expect(createCompany(job)).rejects.toMatchObject({
    name: 'TrackerProcessError',
    message: '创建失败',
  })

  reject('删除失败')

  await expect(
    deleteCompany(
      {
        ...job,
        id,
        user_id: 'owner',
        created_at: '2026-12-11',
        updated_at: '2026-12-11',
        workflow_revision: 0,
        focused_at: null,
        primary_submission_id: null,
        material_updated_at: null,
        scope: { userId: 'owner', generation: 1 },
      },
      vi.fn(),
    ),
  ).rejects.toMatchObject({
    name: 'TrackerProcessError',
    message: '无法确认删除结果，请刷新后核对。',
  })

  expect(notify).not.toHaveBeenCalled()
})

it('配置订阅限制为当前账号，取消时释放该频道，退出异常不被吞掉', async () => {
  const receive = vi.fn()
  const stop = await subscribeToResumeConfigUpdates(receive)
  const [, filter, onChange] = db.on.mock.calls[0]

  expect(filter).toMatchObject({
    table: 'resume_config',
    filter: 'user_id=eq.owner',
  })

  onChange({ eventType: 'UPDATE' })
  expect(receive).toHaveBeenCalledWith({ eventType: 'UPDATE' })
  stop()
  expect(db.removeChannel).toHaveBeenCalledWith(db)

  db.auth.signOut
    .mockResolvedValueOnce({ error: new Error('退出失败') })
    .mockResolvedValueOnce({ error: null })

  await expect(SignOut()).rejects.toThrow('退出失败')
  await expect(SignOut()).resolves.toBeUndefined()
})
