import { expect, it } from 'vitest'
import {
  db,
  reject,
  result,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { DEFAULT_ORDER } from '../../../contracts/fields'
import { uploadOfflineResumeToCloud } from '../form'

const options = { expectedOwner: 'owner', resumeId: crypto.randomUUID() }
const info = { display_name: '原稿', description: '' }
const binding = { source: 'official', templateId: 'modern', templateVersion: 2 }
const data = { templateBinding: binding, self_evaluation: { content: '原文' } }

it('同步直接插入并只取回目标编号，不预读全文', async () => {
  result({ resume_id: options.resumeId, updated_at: 'revision' })

  await uploadOfflineResumeToCloud(data, info, 'default', {
    ...options,
  })

  expect(db.insert).toHaveBeenCalledOnce()
  expect(db.maybeSingle).not.toHaveBeenCalled()
  expect(db.select).toHaveBeenCalledExactlyOnceWith('resume_id')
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

  result({ resume_id: options.resumeId, updated_at: 'revision' })
  await uploadOfflineResumeToCloud(source, variant, 'default', options)

  expect(db.insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      ...variant,
      user_id: options.expectedOwner,
      order: DEFAULT_ORDER,
    }),
  )
})

it('仅唯一键冲突时核实同一账户的目标编号，不下载正文', async () => {
  reject('已存在', { code: '23505' })
  result({ resume_id: options.resumeId })

  expect(
    await uploadOfflineResumeToCloud(data, info, 'default', options),
  ).toEqual({ resume_id: options.resumeId })

  expect(db.eq).toHaveBeenCalledWith('user_id', 'owner')
  expect(db.eq).toHaveBeenCalledWith('resume_id', options.resumeId)
  expect(db.select.mock.calls).toEqual([['resume_id'], ['resume_id']])
})

it('同编号不归本人或上传失败都不能当成同步成功', async () => {
  reject('重复', { code: '23505' })
  result(null)

  await expect(
    uploadOfflineResumeToCloud(data, info, 'default', options),
  ).rejects.toMatchObject({ code: '23505' })

  reject('断网')

  await expect(
    uploadOfflineResumeToCloud(data, info, 'default', options),
  ).rejects.toMatchObject({ message: '断网' })

  expect(db.maybeSingle).toHaveBeenCalledOnce()
})
