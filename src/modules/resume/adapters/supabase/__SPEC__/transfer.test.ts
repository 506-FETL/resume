import { expect, it, vi } from 'vitest'
import {
  db,
  reject,
  resolveRequest,
  result,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { DEFAULT_ORDER } from '../../../contracts/fields'
import { DEFAULT_RESUME_APPEARANCE } from '../../../contracts/schema/config/appearance'
import { TransferConflict } from '../../../domain/transfer'
import { uploadOfflineResumeToCloud } from '../form'

const options = { expectedOwner: 'owner', resumeId: crypto.randomUUID() }
const info = { display_name: '原稿', description: '' }
const binding = { source: 'official', templateId: 'modern', templateVersion: 2 }
const data = { templateBinding: binding, self_evaluation: { content: '原文' } }

const stored = {
  ...info,
  ...DEFAULT_RESUME_APPEARANCE,
  type: 'default',
  user_id: 'owner',
  resume_id: options.resumeId,
  template_binding: binding,
  self_evaluation: data.self_evaluation,
  order: DEFAULT_ORDER,
}

const databaseOrder = [
  'basics',
  'jobIntent',
  'applicationInfo',
  'eduBackground',
  'workExperience',
  'internshipExperience',
  'campusExperience',
  'projectExperience',
  'skillSpecialty',
  'honorsCertificates',
  'selfEvaluation',
  'hobbies',
]

it('新预留直接插入并只取回目标编号，不预读全文', async () => {
  result({ resume_id: options.resumeId, updated_at: 'revision' })

  await uploadOfflineResumeToCloud(data, info, 'default', {
    ...options,
    mode: 'create',
  })

  expect(db.insert).toHaveBeenCalledOnce()
  expect(db.maybeSingle).not.toHaveBeenCalled()
  expect(db.select).toHaveBeenCalledExactlyOnceWith('resume_id')
})

it('未设顺序的旧稿只接受数据库的完整默认顺序，显式空值和自定义顺序不等价', async () => {
  for (const order of [databaseOrder, DEFAULT_ORDER]) {
    result({ ...stored, order })

    await expect(
      uploadOfflineResumeToCloud(data, info, 'default', options),
    ).resolves.toEqual({ resume_id: options.resumeId })
  }

  for (const order of [null, [], [...DEFAULT_ORDER].reverse()]) {
    result(stored)

    await expect(
      uploadOfflineResumeToCloud({ ...data, order }, info, 'default', options),
    ).rejects.toBeInstanceOf(TransferConflict)
  }

  result({ ...stored, order: [...DEFAULT_ORDER].reverse() })

  await expect(
    uploadOfflineResumeToCloud(data, info, 'default', options),
  ).rejects.toBeInstanceOf(TransferConflict)

  expect(db.insert).not.toHaveBeenCalled()
})

it('查重期间切换账号再切回，旧任务不能发出插入', async () => {
  let current = true

  const assertCurrent = vi.fn(() => {
    if (!current) throw new Error('账号已变更')
  })

  resolveRequest.mockImplementationOnce(() => {
    current = false

    return { data: null, error: null }
  })

  result({ resume_id: options.resumeId, updated_at: 'revision' })

  await expect(
    uploadOfflineResumeToCloud(data, info, 'default', {
      ...options,
      assertCurrent,
    }),
  ).rejects.toThrow('账号已变更')

  expect(db.insert).not.toHaveBeenCalled()
})

it('原目标已删除时只读核对，不重建已上传的简历', async () => {
  result(null)
  result({ resume_id: options.resumeId, updated_at: 'revision' })

  await expect(
    uploadOfflineResumeToCloud(data, info, 'default', {
      ...options,
      mode: 'existing',
    }),
  ).rejects.toThrow('已保留本地')

  expect(db.insert).not.toHaveBeenCalled()
})

it('查重未返回合法结果时不把未知状态当成目标不存在', async () => {
  result(undefined)
  result({ resume_id: options.resumeId, updated_at: 'revision' })

  await expect(
    uploadOfflineResumeToCloud(data, info, 'default', options),
  ).rejects.toThrow()

  expect(db.insert).not.toHaveBeenCalled()
})

it('首次插入子稿仅使用已确认的云端父稿，保留岗位文本、改写与失败状态', async () => {
  const variant = {
    ...info,
    parent_resume_id: crypto.randomUUID(),
    derived_status: 'failed' as const,
    linked_jd_text: '岗位说明',
    derived_metadata: {
      changes: [],
      generatedAt: 'now',
      keywords: ['前端'],
      matchRate: 0,
    },
  }

  const source = {
    ...data,
    parent_resume_id: 'local-other',
    user_id: 'stranger',
  }

  result(null)
  result({ resume_id: options.resumeId, updated_at: 'revision' })
  await uploadOfflineResumeToCloud(source, variant, 'default', options)

  expect(db.insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      ...variant,
      user_id: options.expectedOwner,
      order: DEFAULT_ORDER,
    }),
  )

  const row = db.insert.mock.calls[0][0]

  result(row)
  await uploadOfflineResumeToCloud(source, variant, 'default', options)
  result({ ...row, parent_resume_id: null })

  await expect(
    uploadOfflineResumeToCloud(source, variant, 'default', options),
  ).rejects.toBeInstanceOf(TransferConflict)

  expect(db.insert).toHaveBeenCalledOnce()
})

it('重试时核对原目标，缺失、归属变化、正文或样式差异及断网均不通过', async () => {
  const verify = () =>
    uploadOfflineResumeToCloud(data, info, 'default', {
      ...options,
      mode: 'existing',
    })

  result(stored)
  await verify()

  for (const difference of [
    null,
    { user_id: 'other' },
    { resume_id: crypto.randomUUID() },
    { description: null },
    { self_evaluation: { content: '修改' } },
    { visibility: { self_evaluation: false } },
    { template_binding: { ...binding, templateVersion: 3 } },
    { font: { ...stored.font, size: 70 } },
    { linked_jd_text: '新的岗位说明' },
    { derived_status: 'failed' },
    { parent_resume_id: crypto.randomUUID() },
    { derived_metadata: { changes: [] } },
  ]) {
    result(difference && { ...stored, ...difference })
    await expect(verify()).rejects.toThrow('已保留本地')
  }

  reject('断网')
  await expect(verify()).rejects.toMatchObject({ message: '断网' })
  expect(db.insert).not.toHaveBeenCalled()
  expect(db.update).not.toHaveBeenCalled()
})

it.each([400, 0, 504])(
  '请求返回 %s，只有明确拒绝才解除插入限制',
  async (status) => {
    const recordInsert = vi.fn()

    result(null)

    resolveRequest.mockReturnValueOnce({
      data: null,
      error: new Error('未确认'),
      status,
    })

    result(null)

    await expect(
      uploadOfflineResumeToCloud(data, info, 'default', {
        ...options,
        recordInsert,
      }),
    ).rejects.toThrow('未确认')

    expect(recordInsert.mock.calls.flat()).toEqual(
      status === 400 ? ['sending', 'rejected'] : ['sending'],
    )
  },
)
