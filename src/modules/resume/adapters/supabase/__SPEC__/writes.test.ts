import { expect, it, vi } from 'vitest'
import {
  changed,
  db,
  notify,
  result,
  reject,
  user,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import {
  DEFAULT_RESUME_APPEARANCE,
  type PersistedResumeSnapshot,
} from '@/modules/resume/contracts/snapshot'
import * as form from '../form'
import {
  createResumeFromSnapshot,
  findPreparedCloudResume,
} from '@/modules/template/adapters/supabase/create-template'
import { ensureCloudResumeTemplateBinding } from '../../../../template/adapters/supabase/template-binding'
import * as variants from '../../../../optimization/adapters/variant/mutations'
import { fetchVariantTree } from '../../../../optimization/adapters/variant/lineage'
import {
  changeCreationAccount,
  takeCreatedResumeInitialization,
} from '@/modules/creation/application/initialization-handoff'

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

  await createResumeFromSnapshot(prepared)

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

  expect(await form.getAllResumesFromUser()).toMatchObject([
    { templateBinding },
  ])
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
  await form.deleteResume(id)
  expect(db.eq).toHaveBeenLastCalledWith('user_id', owner)
})

const draft = {
  parent: { ...snapshot, resume_id: id, display_name: '主简历' },
  draftId: 'copy',
  keywords: ['前端'],
  jdText: '开发',
  expectedOwner: owner,
}

const copy = { resume_id: 'copy', parent_resume_id: id }

const metadata = {
  keywords: ['前端'],
  changes: [],
  generatedAt: '2026-05-01',
  matchRate: 80,
}

it('派生重试不能覆盖不同父简历；同源草稿重新置为生成中，插入结果未知时按原 ID 确认', async () => {
  result({ ...copy, parent_resume_id: 'other' })

  await expect(variants.cloneResumeAsDraft(draft)).rejects.toThrow(
    '派生目标不一致',
  )

  result(copy)
  result(copy)
  expect(await variants.cloneResumeAsDraft(draft)).toBe('copy')

  expect(db.update).toHaveBeenCalledWith(
    expect.objectContaining({
      display_name: '主简历 - 前端',
      template_binding: templateBinding,
      derived_status: 'generating',
      parent_resume_id: id,
    }),
  )

  result(null)
  reject('timeout')
  result(copy)
  expect(await variants.cloneResumeAsDraft(draft)).toBe('copy')
  expect(db.insert).toHaveBeenCalledOnce()
})

it('只写回改动板块，校验目标账户和原文，完成状态必须得到成功响应', async () => {
  const change = {
    section: 'self_evaluation' as const,
    itemId: 'whole',
    fieldPath: 'content',
    before: '原文',
    after: '新内容',
    matchedKeywords: [],
    reason: '简化',
  }

  await expect(
    variants.applyVariantChanges('copy', snapshot, [change], 'other'),
  ).rejects.toThrow('登录状态已改变')

  await expect(
    variants.applyVariantChanges('copy', snapshot, [
      { ...change, before: '旧草稿' },
    ]),
  ).rejects.toThrow('原文不匹配')

  expect(await variants.applyVariantChanges('copy', snapshot, [])).toBe(
    snapshot,
  )

  expect(db.update).not.toHaveBeenCalled()
  result(null)

  const next = await variants.applyVariantChanges(
    'copy',
    snapshot,
    [change],
    owner,
  )

  expect(next.self_evaluation?.content).toBe('新内容')
  expect(snapshot.self_evaluation?.content).toBe('原文')

  expect(db.update).toHaveBeenCalledWith({
    self_evaluation: { content: '新内容' },
  })

  result(copy)
  await variants.markVariantReady('copy', metadata)

  expect(db.update).toHaveBeenLastCalledWith({
    derived_status: 'ready',
    derived_metadata: metadata,
  })

  result(null)
  await variants.markVariantFailed('copy', 'x'.repeat(220))

  expect(db.update).toHaveBeenLastCalledWith({
    derived_status: 'failed',
    description: '派生失败：' + 'x'.repeat(200),
  })

  result(null)
  await variants.deleteDraftVariant('copy')
  expect(changed.mock.calls).toEqual(Array(4).fill(['copy']))
})

it('账户变更和写入失败不发变更事件，看不到根简历时仅返回当前节点', async () => {
  db.auth.getSession
    .mockResolvedValueOnce(user())
    .mockResolvedValueOnce(user('other'))

  await expect(variants.markVariantReady('copy', metadata)).rejects.toThrow(
    '登录状态已改变',
  )

  for (const run of [
    () => variants.markVariantReady('copy', metadata),
    () => variants.markVariantFailed('copy', '失败'),
    () => variants.deleteDraftVariant('copy'),
  ]) {
    reject('失败')
    await expect(run()).rejects.toMatchObject({ message: '失败' })
  }

  expect(changed).not.toHaveBeenCalled()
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
