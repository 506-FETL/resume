import { useUserStore } from '@/modules/identity/store/account'
import { resumeChanges } from '@/modules/resume/application/changes'
import { afterEach, expect, it, vi } from 'vitest'
import {
  db,
  result,
  reject,
  notify,
  changed,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { getResumeLibraryPage } from '../catalog/library'
import { SignOut } from '../../../../identity/adapters/supabase/auth'
import * as ats from '../../../../optimization/adapters/ats'
import * as mutations from '../../history/mutations'
import * as versions from '../../history/queries/versions'
import { fetchVariantTree } from '@/modules/optimization/adapters/lineage-service'
import * as forms from '../form'
import { deleteOwnedResumes } from '../deletion'
import { DEFAULT_RESUME_APPEARANCE } from '../../../contracts/schema/config/appearance'
import { deletionTarget, versionRow } from '../../history/__SPEC__/fixtures'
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

vi.mock('@/modules/identity/store', () => ({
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

const report = { user_id: 'owner', id: 1, resume_id: id }
const deletion = deletionTarget(id)
const original = versionRow(id)

const version = { resume_id: id, snapshot: { text: '快照' } }

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([
  ['报告', () => ats.applyAtsSuggestions(report, [])],
  ['清单', () => ats.setChecklistProgress(report, 'step', true)],
] as const)(
  '修改%s时由数据库核实权限，拒绝写入时不发布成功通知',
  async (_, save) => {
    reject('权限不足', { code: '42501' })
    await expect(save()).rejects.toThrow()
    expect(db.rpc).toHaveBeenCalledOnce()
    expect(notify).not.toHaveBeenCalled()
  },
)

it.each([
  ['加载报告', () => ats.getAtsFromUserId(id)],
  ['创建报告', () => ats.createAtsConfig({ resume_id: id })],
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
] as const)(
  '会话失效时在数据库访问前拒绝%s',
  async (_, request, expected?: string) => {
    useUserStore.getState().setCurrentUser(null)
    await expect(request()).rejects.toThrow(expected ?? /用户未登[录陆]/)
    expect(db.from).not.toHaveBeenCalled()
    expect(db.rpc).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  },
)

it('谱系查询由 RLS 限制可见范围，拒绝时不把错误当成空数据', async () => {
  reject('无权读取')

  await expect(fetchVariantTree(id)).rejects.toMatchObject({
    message: '无权读取',
  })

  expect(db.auth.getSession).not.toHaveBeenCalled()
})

it('不同账号不能完成上一账号的离线同步', async () => {
  const expectedOwner = 'previous'

  await expect(
    forms.uploadOfflineResumeToCloud({}, { display_name: '简历' }, 'default', {
      expectedOwner,
      resumeId: id,
    }),
  ).rejects.toThrow('登录状态已改变')

  expect(db.insert).not.toHaveBeenCalled()
  expect(db.update).not.toHaveBeenCalled()
})

it('读谱系失败要传回原错误，不发送记为成功的通知', async () => {
  reject('父节点不可读')

  await expect(fetchVariantTree(id)).rejects.toMatchObject({
    message: '父节点不可读',
  })

  result({ resume_id: id, parent_resume_id: null })
  reject('子节点不可读')

  await expect(fetchVariantTree(id)).rejects.toMatchObject({
    message: '子节点不可读',
  })

  result({ resume_id: id, parent_resume_id: null })
  result(null)
  await expect(fetchVariantTree(id)).rejects.toThrow('返回格式异常')

  expect(changed).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it('简历列表与增删失败时保留原错误，拒绝无效云端编号', async () => {
  reject('读取失败')

  await expect(getResumeLibraryPage('owner', 'all', 0)).rejects.toMatchObject({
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

  await expect(deleteOwnedResumes(['local-x'])).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })

  expect(db.delete).not.toHaveBeenCalled()
  reject('删除失败')

  await expect(deleteOwnedResumes([id])).rejects.toMatchObject({
    message: '删除失败',
  })

  expect(changed).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

function save(config: Record<string, unknown> = {}) {
  return saveResumeDocument(
    id,
    'owner',
    { document_data: 'bytes', metadata: {}, heads: [], document_version: 1 },
    null,
    { config },
  )
}

it('配置提交必须返回本简历的有效保存时间，单独写文档可以没有时间', async () => {
  const saved = {
    resume_id: id,
    updated_at: '2026-12-21T10:30:00+08:00',
    display_name: '原稿',
    description: null,
    type: 'default',
  }

  const documentOnly = { ...saved, updated_at: null }
  const config = { display_name: '原稿' }

  for (const invalid of [
    null,
    {},
    documentOnly,
    { ...saved, resume_id: 'other' },
    { ...saved, updated_at: '错误时间' },
  ]) {
    result(invalid)
    await expect(save(config)).rejects.toThrow('保存结果')
  }

  expect(changed).not.toHaveBeenCalled()
  result(documentOnly)
  await expect(save()).resolves.toMatchObject(documentOnly)
  result(saved)
  await expect(save(config)).resolves.toMatchObject(saved)
})

it('权限问题与回执丢失给出不同的保存提示', async () => {
  reject('denied', { code: '42501' })
  await expect(save()).rejects.toThrow('当前账号无法保存')
  reject('transport')

  await expect(save()).rejects.toMatchObject({
    message: expect.stringContaining('未能确认'),
    cause: { message: 'transport' },
  })

  expect(changed).not.toHaveBeenCalled()
})

it('删除历史版本确实成功后才通知版本列表', async () => {
  const publish = vi.spyOn(resumeChanges, 'publish')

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

  expect(publish).not.toHaveBeenCalled()
  result(7)
  await mutations.deleteResumeHistoryVersion(deletion)

  expect(publish).toHaveBeenCalledWith('owner', 'version')
  publish.mockRestore()
})

it('分享缺少批次或分页信息单独报错', async () => {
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

  await expect(createCompany(job, crypto.randomUUID())).rejects.toMatchObject({
    name: 'TrackerProcessError',
    message: '创建失败',
  })

  db.functions.invoke.mockRejectedValueOnce(Error('删除失败'))

  await expect(deleteCompany([id])).rejects.toMatchObject({
    name: 'TrackerProcessError',
    message: '无法确认删除结果，请刷新后核对。',
  })

  expect(notify).not.toHaveBeenCalled()
})

it('配置订阅限制为当前账号，取消时释放该频道，退出异常不被吞掉', async () => {
  const receive = vi.fn()
  const stop = subscribeToResumeConfigUpdates('owner', receive)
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
