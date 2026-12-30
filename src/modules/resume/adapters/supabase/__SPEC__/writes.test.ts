import { expect, it, vi } from 'vitest'
import {
  changed,
  db,
  notify,
  result,
  reject,
  user,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { getResumeLibraryPage } from '../catalog/library'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import * as form from '../form'
import {
  createResumeFromSnapshot,
  findPreparedCloudResume,
} from '@/modules/resume/adapters/supabase/create-snapshot'
import { ensureCloudResumeTemplateBinding } from '@/modules/resume/library/adapters/cloud-documents'
import { deleteOwnedResumes } from '../deletion'
import { browserResumePersistence } from '@/modules/resume/creation/template/browser-persistence'
import { persistPreparedResume } from '@/modules/resume/creation/template/persist'
import { CreationWriteRejected } from '@/modules/resume/creation/contracts/creation'
import { fetchVariantTree } from '@/modules/optimization/adapters/lineage-service'
import {
  changeCreationAccount,
  takeCreatedResumeInitialization,
} from '@/modules/resume/adapters/automerge/initialization'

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

it('本地同步只上传白名单字段，重试比较正文和模板，字段顺序不同也能确认同一份', async () => {
  result(null)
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
  result({ ...payload, basics: { links: ['a', 'b'], name: '原文' } })
  expect(await upload()).toEqual({ resume_id: id })
  result({ ...payload, basics: { name: '更改' } })
  await expect(upload()).rejects.toThrow('已保留本地简历')
  expect(db.insert).toHaveBeenCalledOnce()
  result(null)
  reject('响应丢失')
  result(payload)
  expect(await upload()).toEqual({ resume_id: id })
  expect(notify).toHaveBeenCalledTimes(1)
})

it('读取后切换账户不能继续同步，分析上传只回读正文和标签', async () => {
  result(null)

  db.auth.getSession
    .mockResolvedValueOnce(user())
    .mockResolvedValueOnce(user('other'))

  await expect(upload()).rejects.toThrow('登录状态已改变')
  expect(db.insert).not.toHaveBeenCalled()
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

it.each(['失效', '读取失败'])(
  '云端创建前会话%s，明确未写入，无需再查创建结果',
  async (failure) => {
    if (failure === '失效')
      db.auth.getSession.mockResolvedValueOnce({ data: { session: null } })
    else db.auth.getSession.mockRejectedValueOnce(new Error('无法读取会话'))

    await expect(
      persistPreparedResume(prepared, browserResumePersistence),
    ).rejects.toBeInstanceOf(CreationWriteRejected)

    expect(db.auth.getSession).toHaveBeenCalledOnce()
    expect(db.from).not.toHaveBeenCalled()
  },
)

it('创建和首次加载使用服务端返回的快照，严格限定发起账户与操作编号', async () => {
  changeCreationAccount(owner)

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

  await browserResumePersistence.insert(prepared)

  expect(takeCreatedResumeInitialization(id, owner)?.snapshot).toMatchObject({
    templateBinding,
    self_evaluation: { content: '云端' },
  })

  expect(takeCreatedResumeInitialization(id, owner)).toBeUndefined()
  expect(changed).toHaveBeenCalledWith(id)
})

it('缺失模板仅按当前旧值补写，并发修改以再次读取为准', async () => {
  result(null)
  result({ template_binding: templateBinding })

  expect(await ensureCloudResumeTemplateBinding(id, owner, null)).toEqual(
    templateBinding,
  )

  expect(db.or).toHaveBeenCalledWith(
    expect.stringContaining('template_binding.is.null'),
  )

  result(null)
  result(null)

  await expect(
    ensureCloudResumeTemplateBinding(id, owner, { invalid: 1 }),
  ).rejects.toMatchObject({ code: 'RESUME_NOT_FOUND' })

  result([{ resume_id: id, template_binding: templateBinding }])

  expect(await getResumeLibraryPage('owner', 'pending', 0)).toMatchObject([
    { templateBinding },
  ])
})

it('新简历使用模板外观，返回非法 ID 不能宣告成功，批量删除仅报告实际删除项', async () => {
  await expect(
    form.createNewResume(loadDefaults, {}, 'default', {
      expectedOwner: 'other',
    }),
  ).rejects.toThrow('账号已改变')

  result({ resume_id: 'bad' })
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

  const target = {
    id,
    revision: 'r',
    impact: {
      revision: 'r',
      versions: 0,
      jobs: 0,
      comments: 0,
      shares: 0,
      dependent: false,
    },
  }

  const other = { ...target, id: crypto.randomUUID() }

  await expect(
    deleteOwnedResumes(owner, [target, { ...other, id: 'bad' }]),
  ).rejects.toMatchObject({ code: 'RESUME_NOT_FOUND' })

  const receipts = [
    { id, status: 'removed' },
    { id: other.id, status: 'changed' },
  ]

  result(receipts)
  expect(await deleteOwnedResumes(owner, [target, other])).toEqual(receipts)
  expect(changed.mock.calls).toEqual([[id]])
  result(null)
  await expect(deleteOwnedResumes(owner, [target])).rejects.toThrow('无法确认')
  result([receipts[1]])
  await expect(deleteOwnedResumes(owner, [target])).rejects.toThrow('不一致')
  result([receipts[0]])

  await expect(deleteOwnedResumes(owner, [target, other])).rejects.toThrow(
    '不完整',
  )

  expect(changed).toHaveBeenCalledOnce()

  expect(db.rpc).toHaveBeenLastCalledWith('delete_confirmed_resumes', {
    p_owner: owner,
    p_targets: [target, other],
  })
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
