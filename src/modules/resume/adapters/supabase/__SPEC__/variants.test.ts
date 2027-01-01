import { expect, it, vi } from 'vitest'
import {
  db,
  changed,
  resolveRequest,
  result,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { saveCloudVariant } from '../variants'

const input = {
  parent_resume_id: 'parent',
  display_name: '新简历',
  description: '岗位版本',
  linked_jd_text: '岗位描述',
  derived_status: 'ready' as const,
  derived_metadata: {
    keywords: ['开发'],
    changes: [],
    matchRate: 1,
    generatedAt: 'now',
  },
  snapshot: { self_evaluation: { content: '已改写' } },
}

it('云端按当前用户直接插入已完成的副本', async () => {
  result({ updated_at: 'r1' })

  const { draftId, revision } = await saveCloudVariant(input, 'owner', vi.fn())

  expect(revision).toBe('r1')

  expect(db.insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      resume_id: draftId,
      user_id: 'owner',
      parent_resume_id: 'parent',
      derived_status: 'ready',
      self_evaluation: input.snapshot.self_evaluation,
      derived_metadata: input.derived_metadata,
    }),
  )

  expect(db.update).not.toHaveBeenCalled()
  expect(changed).toHaveBeenCalledWith(draftId)
})

it('写入响应丢失，只按当前用户和本次编号读回一次，不重复创建', async () => {
  resolveRequest.mockReturnValueOnce({
    status: 504,
    error: { message: '超时' },
  })

  result({ updated_at: 'saved' })

  const { draftId, revision } = await saveCloudVariant(input, 'owner', vi.fn())

  expect(db.insert).toHaveBeenCalledOnce()
  expect(db.eq).toHaveBeenCalledWith('resume_id', draftId)
  expect(db.eq).toHaveBeenCalledWith('user_id', 'owner')
  expect(revision).toBe('saved')
})

it('未登录或写入失败不通知保存成功', async () => {
  await expect(saveCloudVariant(input, null, vi.fn())).rejects.toThrow(
    '请先登录',
  )

  expect(db.insert).not.toHaveBeenCalled()

  resolveRequest.mockReturnValueOnce({
    status: 403,
    error: { message: '写入失败' },
  })

  await expect(saveCloudVariant(input, 'owner', vi.fn())).rejects.toMatchObject(
    { message: '写入失败' },
  )

  expect(db.maybeSingle).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
})
