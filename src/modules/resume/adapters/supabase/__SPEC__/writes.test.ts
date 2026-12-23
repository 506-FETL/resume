import { expect, it, vi } from 'vitest'
import {
  changed,
  db,
  notify,
  result,
  reject,
  user,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { getAllResumesFromUser } from '../catalog/sync'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import * as form from '../form'
import {
  createResumeFromSnapshot,
  findPreparedCloudResume,
} from '@/modules/resume/adapters/supabase/create-snapshot'
import { ensureCloudResumeTemplateBinding } from '../template-binding'
import { browserResumePersistence } from '@/flows/resume/creation/template/browser-persistence'
import { fetchVariantTree } from '@/composition/optimization/lineage'
import {
  changeCreationAccount,
  takeCreatedResumeInitialization,
} from '@/composition/resume/document/initialization'

vi.mock('@/store/user', () => ({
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

it('创建和首次加载使用服务端返回的快照，严格限定发起账户与操作编号', async () => {
  changeCreationAccount(owner)

  const prepared = {
    operationId: id,
    resumeId: id,
    ownerId: owner,
    mode: 'cloud' as const,
    displayName: '名称',
    description: '描述',
    snapshot,
  }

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

  expect(await getAllResumesFromUser()).toMatchObject([{ templateBinding }])
})

it('新简历使用模板外观，返回非法 ID 不能宣告成功，批量删除仅报告实际删除项', async () => {
  await expect(
    form.createNewResume({}, 'default', { expectedOwner: 'other' }),
  ).rejects.toThrow('账号已改变')

  result({ resume_id: 'bad' })
  await expect(form.createNewResume()).rejects.toThrow('编号')
  expect(changed).not.toHaveBeenCalled()
  result({ resume_id: id })
  expect(await form.createNewResume()).toEqual({ resume_id: id })

  expect(db.insert).toHaveBeenCalledWith(
    expect.objectContaining({ font: { size: 16 }, user_id: owner }),
  )

  changed.mockClear()

  await expect(
    form.deleteOwnedResumes(owner, [id, 'bad']),
  ).rejects.toMatchObject({ code: 'RESUME_NOT_FOUND' })

  result([{ resume_id: id }])

  expect(
    await form.deleteOwnedResumes(owner, [id, crypto.randomUUID()]),
  ).toEqual([id])

  expect(changed.mock.calls).toEqual([[id]])
  result(null)

  await expect(form.deleteResume(id)).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })

  expect(changed).toHaveBeenCalledOnce()
  result({ resume_id: crypto.randomUUID() })

  await expect(form.deleteResume(id)).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })

  expect(changed).toHaveBeenCalledOnce()
  result({ resume_id: id })
  await form.deleteResume(id)

  expect(db.eq.mock.calls.slice(-2)).toEqual([
    ['resume_id', id],
    ['user_id', owner],
  ])

  expect(db.eq).toHaveBeenLastCalledWith('user_id', owner)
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
