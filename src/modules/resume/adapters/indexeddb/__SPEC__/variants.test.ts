import { expect, it, vi } from 'vitest'
import { binding, database, seed, transaction } from './memory-database'
import { buildResumeSnapshot } from '../../../domain/history/build-snapshot'
import type { RewritePlan } from '../../../domain/variant/apply-changes'
import {
  applyOfflineVariantChanges,
  cloneOfflineResumeAsDraft,
  deleteOfflineDraftVariant,
  markOfflineVariantFailed,
} from '../variants'
import { getOfflineResumeById } from '@/modules/resume/library/adapters/local-documents'
import { updateOfflineResume } from '../mutations'
import {
  reserveDerivedPreparationId,
  completeDerivedPreparation,
} from '@/modules/optimization/adapters/preparation/storage'

const parentResumeId = 'local-original'
const draftId = 'local-copy'

const parentSnapshot = buildResumeSnapshot({
  templateBinding: binding,
  self_evaluation: { content: '原文' },
})

const keywords = ['前端']

const args = {
  assertCurrent: () => {},
  parentResumeId,
  draftId,
  parentSnapshot,
  jdText: '职位要求',
  keywords,
}

const plan: RewritePlan = {
  changes: [
    {
      section: 'self_evaluation',
      fieldPath: 'content',
      itemId: 'whole',
      before: '原文',
      after: '改写后',
      matchedKeywords: keywords,
      reason: '职责',
    },
  ],
  keywords,
  generatedAt: '2026-12-22T00:00:00Z',
  matchRate: () => 1,
}

async function openDraft() {
  seed(parentResumeId, { data: parentSnapshot })

  return cloneOfflineResumeAsDraft(args)
}

it('同一读写事务内比对实际副本和原文，写出完成回执后保留父稿', async () => {
  const draft = await openDraft()

  transaction.mockClear()

  const receipt = await applyOfflineVariantChanges(draft, plan, vi.fn())

  expect(transaction).toHaveBeenCalledExactlyOnceWith('resumes', 'readwrite')

  expect(await getOfflineResumeById(draftId)).toMatchObject({
    data: { self_evaluation: { content: '改写后' } },
    derived_metadata: receipt.metadata,
    derived_status: 'ready',
  })

  expect((await getOfflineResumeById(parentResumeId))?.data).toEqual(
    parentSnapshot,
  )

  expect((await cloneOfflineResumeAsDraft(args)).completed).toEqual(
    receipt.metadata,
  )

  await expect(markOfflineVariantFailed(draft, '响应超时')).rejects.toThrow(
    '副本已更改',
  )

  await expect(
    deleteOfflineDraftVariant({ ...draft, status: 'generating' }),
  ).rejects.toThrow('副本已更改')
})

it('同一毫秒多次编辑也校验实际内容，重试相同编号时保留手工改写', async () => {
  const draft = await openDraft()
  const copy = await getOfflineResumeById(draftId)

  seed(draftId, {
    ...copy,
    data: { ...draft.snapshot, self_evaluation: { content: '手工改写' } },
  })

  await expect(
    applyOfflineVariantChanges(draft, plan, vi.fn()),
  ).rejects.toThrow('副本已更改')

  await expect(cloneOfflineResumeAsDraft(args)).rejects.toThrow('副本已更改')

  expect(
    (await getOfflineResumeById(draftId))?.data.self_evaluation?.content,
  ).toBe('手工改写')
})

it('已删除的副本不能被改写重建，任务取消时正文与状态一起保留', async () => {
  const draft = await openDraft()

  expect(await cloneOfflineResumeAsDraft(args)).toEqual(draft)

  await expect(
    applyOfflineVariantChanges(draft, plan, () => {
      throw new Error('账户已切换')
    }),
  ).rejects.toThrow('账户已切换')

  expect(await getOfflineResumeById(draftId)).toMatchObject({
    data: parentSnapshot,
    derived_status: 'generating',
  })

  await deleteOfflineDraftVariant({ ...draft, status: 'generating' })

  await expect(
    applyOfflineVariantChanges(draft, plan, vi.fn()),
  ).rejects.toThrow('副本已更改或删除')

  expect(await database.get('resumes', draftId)).toBeUndefined()
})

it('回收旧任务的重试编号不能误删下一轮目标', async () => {
  const key = '任务'
  const original = await reserveDerivedPreparationId(key, true)

  await completeDerivedPreparation(key, original.draftId)

  const next = await reserveDerivedPreparationId(key, true)

  expect(next.newlyReserved).toBe(true)
  expect(next.draftId).not.toBe(original.draftId)
  await completeDerivedPreparation(key, original.draftId)

  expect(await reserveDerivedPreparationId(key, true)).toEqual({
    ...next,
    newlyReserved: false,
  })
})

it('可以丢弃本次离线岗位版结果，不能丢弃旧任务的修订', async () => {
  const draft = await openDraft()
  const { revision } = await applyOfflineVariantChanges(draft, plan, vi.fn())
  const target = { ...draft, status: 'ready' as const, revision }

  await expect(
    deleteOfflineDraftVariant({ ...target, revision: draft.revision }),
  ).rejects.toThrow('副本已更改')

  await expect(
    deleteOfflineDraftVariant({ ...target, parentResumeId: 'local-other' }),
  ).rejects.toThrow('副本已更改')

  await deleteOfflineDraftVariant(target)
  expect(await getOfflineResumeById(draftId)).toBeUndefined()

  expect((await getOfflineResumeById(parentResumeId))?.data).toEqual(
    parentSnapshot,
  )
})

it.each(['failed', 'ready'] as const)(
  '处于 %s 的副本经人工改写后不能被旧任务丢弃',
  async (status) => {
    const draft = await openDraft()

    const revision =
      status === 'ready'
        ? (await applyOfflineVariantChanges(draft, plan, vi.fn())).revision
        : await markOfflineVariantFailed(draft, '已取消')

    await updateOfflineResume(draftId, () => ({
      self_evaluation: { content: '手工改写' },
    }))

    await expect(
      deleteOfflineDraftVariant({ ...draft, revision, status }),
    ).rejects.toThrow('副本已更改')

    expect(
      (await getOfflineResumeById(draftId))?.data.self_evaluation?.content,
    ).toBe('手工改写')
  },
)

it('离线首次复制和恢复前校验任务，取消后不创建也不重置失败副本', async () => {
  seed(parentResumeId, { data: parentSnapshot })

  const cancelled = () =>
    cloneOfflineResumeAsDraft({
      ...args,
      assertCurrent() {
        throw new Error('任务已失效')
      },
    })

  await expect(cancelled()).rejects.toThrow('任务已失效')
  expect(await database.get('resumes', draftId)).toBeUndefined()

  const draft = await openDraft()

  await markOfflineVariantFailed(draft, '已取消')
  await expect(cancelled()).rejects.toThrow('任务已失效')

  expect(await getOfflineResumeById(draftId)).toMatchObject({
    derived_status: 'failed',
  })
})

it('显式重试只恢复选中的失败版本，不能复活已删副本或接管进行中的任务', async () => {
  const draft = await openDraft()

  const retry = (retryRevision: string) =>
    cloneOfflineResumeAsDraft({ ...args, retryRevision })

  await expect(retry(draft.revision)).rejects.toThrow('副本已更改')

  const revision = await markOfflineVariantFailed(draft, '网络失败')

  await expect(retry(draft.revision)).rejects.toThrow('副本已更改')

  const next = await retry(revision)

  expect(next.draftId).toBe(draftId)
  await deleteOfflineDraftVariant({ ...next, status: 'generating' })
  await expect(retry(revision)).rejects.toThrow('副本已更改')
  expect(await getOfflineResumeById(draftId)).toBeFalsy()
})

it('显式恢复本地失败副本后，其他普通定制不能接管该任务', async () => {
  const draft = await openDraft()
  const retryRevision = await markOfflineVariantFailed(draft, '失败')

  const resumed = await cloneOfflineResumeAsDraft({
    ...args,
    retryRevision,
    retryAttemptId: 'owner-window',
  })

  await expect(cloneOfflineResumeAsDraft(args)).rejects.toThrow('正在生成')

  await expect(
    cloneOfflineResumeAsDraft({
      ...args,
      retryRevision,
      retryAttemptId: 'another-window',
    }),
  ).rejects.toThrow('正在生成')

  expect(await getOfflineResumeById(draftId)).toMatchObject({
    updated_at: resumed.revision,
    derived_status: 'generating',
  })
})
