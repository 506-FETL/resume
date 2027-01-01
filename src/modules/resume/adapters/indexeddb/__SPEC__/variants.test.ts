import { expect, it, vi } from 'vitest'
import { database, seed } from './memory-database'
import { saveOfflineVariant } from '../variants'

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

it('生成成功直接写入完整副本，原稿内容不变', async () => {
  seed('parent', { data: { self_evaluation: { content: '原文' } } })

  const { draftId, revision } = await saveOfflineVariant(input, vi.fn())

  expect(draftId).toMatch(/^local-/)

  expect(await database.get('resumes', draftId)).toMatchObject({
    parent_resume_id: 'parent',
    derived_status: 'ready',
    updated_at: revision,
    data: input.snapshot,
    derived_metadata: input.derived_metadata,
  })

  expect(await database.get('resumes', 'parent')).toMatchObject({
    data: { self_evaluation: { content: '原文' } },
  })
})

it('原稿已删或已取消时不创建副本', async () => {
  await expect(saveOfflineVariant(input, vi.fn())).rejects.toThrow(
    '源简历不存在',
  )

  seed('parent')

  await expect(
    saveOfflineVariant(input, () => {
      throw new Error('已取消')
    }),
  ).rejects.toThrow('已取消')

  expect(await database.count('resumes')).toBe(1)
})
