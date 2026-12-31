import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { expect, it, vi } from 'vitest'
import {
  changed,
  db,
  notify,
  result,
  resolveRequest,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { getResumeLibraryPage } from '../catalog/library'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import * as form from '../form'
import {
  createResumeFromSnapshot,
  findPreparedCloudResume,
} from '@/modules/resume/adapters/supabase/create-snapshot'
import { readCloudResume } from '@/modules/resume/library/adapters/cloud-documents'
import { deleteOwnedResumes } from '../deletion'
import { fetchVariantTree } from '@/modules/optimization/adapters/lineage-service'

vi.mock('@/modules/identity/store', () => ({
  default: {
    subscribe: vi.fn(),
    getState: () => ({ currentUser: { id: 'owner' } }),
  },
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: {},
}))

vi.mock('@/modules/template/application/runtime/resolve-template', () => ({
  resolveTemplate: async () => ({ appearanceDefaults: { font: { size: 16 } } }),
}))

vi.mock('@/modules/template/adapters/source/default-selection', () => ({
  resolveDefaultTemplateBinding: async () => ({
    source: 'official',
    templateId: 'basic',
    templateVersion: 1,
  }),
  getDefaultTemplateSelection: async () => ({
    template: { templateId: 'basic', templateVersion: 1 },
  }),
}))

const id = crypto.randomUUID()

const templateBinding = {
  source: 'official' as const,
  templateId: 'classic',
  templateVersion: 2,
}

const loadDefaults = async () => ({
  binding: templateBinding,
  appearance: {
    ...DEFAULT_RESUME_APPEARANCE,
    font: { ...DEFAULT_RESUME_APPEARANCE.font, size: 16 },
  },
})

const snapshot = {
  type: 'default',
  ...DEFAULT_RESUME_APPEARANCE,
  templateBinding,
  self_evaluation: { content: '原文' },
} as PersistedResumeSnapshot

const owner = 'owner'
const options = { resumeId: id, expectedOwner: owner }

const upload = () =>
  form.uploadOfflineResumeToCloud(
    {
      templateBinding,
      basics: { name: '原文', links: ['a', 'b'] },
      user_id: 'stranger',
      extra: 'skip',
    },
    { display_name: '简历' },
    'default',
    options,
  )

it('本地同步只上传白名单字段，正文不能改写用户和目标编号', async () => {
  result({ resume_id: id })
  expect(await upload()).toEqual({ resume_id: id })

  const payload = db.insert.mock.calls[0][0]

  expect(payload).toMatchObject({
    user_id: owner,
    template_binding: templateBinding,
    resume_id: id,
  })

  expect(payload).not.toHaveProperty('extra')
  expect(payload).not.toHaveProperty('templateBinding')
  expect(notify).toHaveBeenCalledTimes(1)
})

it('切换账户不能继续同步，分析上传只回读正文和标签', async () => {
  useUserStore.getState().setCurrentUser({ id: 'other' } as SupabaseUser)
  await expect(upload()).rejects.toThrow('登录状态已改变')
  expect(db.insert).not.toHaveBeenCalled()
  useUserStore.getState().setCurrentUser({ id: owner } as SupabaseUser)
  result({ resume_id: id })

  await form.uploadOfflineResumeToCloud(
    {},
    { display_name: '简历' },
    'default',
    { forAnalysis: true, expectedOwner: owner },
  )

  expect(db.select).toHaveBeenLastCalledWith(
    expect.stringContaining('display_name,updated_at,basics'),
  )
})

const prepared = {
  operationId: id,
  resumeId: id,
  ownerId: owner,
  mode: 'cloud' as const,
  displayName: '名称',
  description: '描述',
  snapshot,
}

it('未登录不写入，创建和读取不再重复获取会话', async () => {
  useUserStore.getState().setCurrentUser(null)
  await expect(createResumeFromSnapshot(prepared)).rejects.toThrow()
  expect(db.auth.getSession).not.toHaveBeenCalled()
  expect(db.from).not.toHaveBeenCalled()
})

it('助手创建断线才按原编号核实，已明确拒绝的请求不再回查', async () => {
  const create = () =>
    form.createNewResume(loadDefaults, {}, 'default', { operationId: id })

  resolveRequest.mockReturnValueOnce({ error: { message: '断线' }, status: 0 })
  result({ resume_id: id })
  expect(await create()).toEqual({ resume_id: id })
  expect(db.insert).toHaveBeenCalledOnce()

  expect(db.eq.mock.calls).toEqual([
    ['user_id', owner],
    ['resume_id', id],
  ])

  resolveRequest.mockReturnValueOnce({
    error: { message: '无权限' },
    status: 403,
  })

  await expect(create()).rejects.toMatchObject({ message: '无权限' })
  expect(db.maybeSingle).toHaveBeenCalledOnce()
})

it('创建只取回摘要，严格限定发起账户与操作编号', async () => {
  await expect(
    createResumeFromSnapshot({ ...prepared, ownerId: 'other' }),
  ).rejects.toThrow('登录状态已改变')

  await expect(
    findPreparedCloudResume({ ...prepared, operationId: 'other' }),
  ).rejects.toThrow('操作无效')

  result(null)
  expect(await findPreparedCloudResume(prepared)).toBeNull()

  result({
    resume_id: id,
    template_binding: templateBinding,
    updated_at: '2026-02-01',
    self_evaluation: { content: '云端' },
  })

  await createResumeFromSnapshot(prepared)

  expect(db.select).toHaveBeenLastCalledWith(
    'resume_id,display_name,description,created_at,updated_at',
  )

  expect(changed).toHaveBeenCalledWith(id)
})

it('云端简历读取只取一次且不改写修订，列表保留已有的模板版本', async () => {
  result({ resume_id: id, template_binding: null, updated_at: 'r1' })
  expect(await readCloudResume(id)).toMatchObject({ updated_at: 'r1' })
  expect(db.select).toHaveBeenCalledOnce()
  expect(db.update).not.toHaveBeenCalled()

  result([
    {
      resume_id: id,
      template_binding: templateBinding,
      derived_status: 'failed',
    },
  ])

  expect(await getResumeLibraryPage('owner', 'all', 0)).toMatchObject([
    { templateBinding, derived_status: 'failed' },
  ])
})

it('新简历使用模板外观，返回缺少编号 不能宣告成功，批量删除仅报告实际删除项', async () => {
  await expect(
    form.createNewResume(loadDefaults, {}, 'default', {
      expectedOwner: 'other',
    }),
  ).rejects.toThrow('账号已改变')

  result({})
  await expect(form.createNewResume(loadDefaults)).rejects.toThrow('编号')
  expect(changed).not.toHaveBeenCalled()
  result({ resume_id: id })
  expect(await form.createNewResume(loadDefaults)).toEqual({ resume_id: id })

  expect(db.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      font: expect.objectContaining({ size: 16 }),
      user_id: owner,
    }),
  )

  changed.mockClear()

  const other = crypto.randomUUID()

  await expect(deleteOwnedResumes([id, 'bad'])).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })

  result([id])
  expect(await deleteOwnedResumes([id, other])).toEqual([id])
  expect(changed.mock.calls).toEqual([[id]])

  expect(db.rpc).toHaveBeenLastCalledWith('delete_confirmed_resumes', {
    p_resume_ids: [id, other],
  })

  result(null)
  await expect(deleteOwnedResumes([id])).rejects.toThrow('无法确认')
  expect(changed).toHaveBeenCalledOnce()
})

const copy = { resume_id: 'copy', parent_resume_id: id }

it('看不到根简历时仅返回当前节点', async () => {
  result(null)

  expect(await fetchVariantTree('copy')).toMatchObject({
    root: { resumeId: 'copy', children: [] },
  })
})

it('派生父链循环和重复子项不会重复展示节点', async () => {
  result(copy)
  result({ resume_id: id, parent_resume_id: 'copy' })
  result([copy, copy])
  result([{ resume_id: id, parent_resume_id: 'copy' }])

  expect((await fetchVariantTree('copy')).root).toMatchObject({
    resumeId: id,
    children: [{ resumeId: 'copy', children: [] }],
  })
})
