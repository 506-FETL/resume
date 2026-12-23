import { expect, it, vi } from 'vitest'
import {
  changed,
  db,
  notify,
  reject,
  resolveRequest,
  result,
  user,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { buildResumeSnapshot } from '../../../domain/history/build-snapshot'
import type { RewritePlan } from '../../../domain/variant/apply-changes'
import type { VariantDraft } from '../../../domain/variant/draft'
import * as variants from '../variants'
import { renderFields } from '../render-record'

const templateBinding = {
  source: 'official' as const,
  templateId: 'classic',
  templateVersion: 1,
}

const snapshot = buildResumeSnapshot({
  templateBinding,
  self_evaluation: { content: '原文' },
})

const copy = '00000000-0000-0000-0000-000000000012'

const intent = {
  draftId: copy,
  parentResumeId: 'original',
  jdText: '岗位要求',
}

const args = {
  assertCurrent: () => {},
  draftId: intent.draftId,
  jdText: intent.jdText,
  parent: {
    ...snapshot,
    resume_id: intent.parentResumeId,
    display_name: '原简历',
  },
  keywords: ['前端'],
  expectedOwner: 'owner',
}

const draft: VariantDraft = {
  ...intent,
  ownerId: args.expectedOwner,
  revision: 'r1',
  snapshot,
}

const prior = {
  ...renderFields(snapshot),
  user_id: args.expectedOwner,
  resume_id: intent.draftId,
  parent_resume_id: intent.parentResumeId,
  linked_jd_text: intent.jdText,
  derived_status: 'generating',
  updated_at: draft.revision,
}

const plan: RewritePlan = {
  keywords: args.keywords,
  matchRate: (_keywords, body) =>
    body.self_evaluation?.content === '新内容' ? 1 : 0,
  generatedAt: '2026-12-22T00:00:00Z',
  changes: [
    {
      section: 'self_evaluation',
      fieldPath: 'content',
      itemId: 'whole',
      before: '原文',
      after: '新内容',
      matchedKeywords: ['前端'],
      reason: '职责',
    },
  ],
}

const metadata = {
  changes: plan.changes,
  keywords: plan.keywords,
  generatedAt: plan.generatedAt,
  matchRate: 1,
}

const ready = {
  ...prior,
  self_evaluation: { ...snapshot.self_evaluation, content: '新内容' },
  derived_status: 'ready',
  derived_metadata: metadata,
  updated_at: 'r2',
}

const apply = (assertCurrent: () => void = vi.fn()) =>
  variants.applyVariantChanges(draft, plan, assertCurrent)

const clone = () => variants.cloneResumeAsDraft(args)

it('首建复用简历持久字段与落库的副本修订，不复制父稿的身份', async () => {
  result(null)
  result(prior)
  expect(await clone()).toMatchObject(draft)

  expect(db.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      resume_id: copy,
      user_id: 'owner',
      parent_resume_id: 'original',
      display_name: '原简历 - 前端',
      template_binding: templateBinding,
    }),
  )

  expect(db.insert.mock.calls[0][0]).not.toHaveProperty('templateBinding')
  expect(notify).toHaveBeenCalledOnce()
  expect(changed).toHaveBeenCalledWith(copy)
})

it('同编号重试核对来源与实际正文，已编辑的副本和已经完成的副本都不重置', async () => {
  result({ ...prior, parent_resume_id: 'other' })
  await expect(clone()).rejects.toThrow('派生目标不一致')
  result({ ...prior, self_evaluation: { content: '手改' } })
  await expect(clone()).rejects.toThrow('副本已更改')
  result(ready)
  expect(await clone()).toMatchObject({ completed: metadata, revision: 'r2' })
  result({ ...ready, self_evaluation: { content: '继续手改' } })
  await expect(clone()).rejects.toThrow('副本已更改')
  expect(db.update).not.toHaveBeenCalled()
  expect(db.insert).not.toHaveBeenCalled()
})

it('失败草稿只恢复任务字段，插入结果未知时按固定编号找回已保存副本', async () => {
  result({ ...prior, derived_status: 'failed' })
  result(null)
  result({ ...prior, updated_at: 'r2' })
  expect(await clone()).toMatchObject({ revision: 'r2' })
  expect(db.rpc).toHaveBeenCalledTimes(2)

  expect(db.rpc).toHaveBeenLastCalledWith('transition_resume_variant', {
    p_resume_id: copy,
    p_revision: 'r1',
    p_status: 'generating',
    p_description: expect.stringContaining('JD 变体'),
    p_metadata: {
      keywords: args.keywords,
      changes: [],
      matchRate: 0,
      generatedAt: expect.any(String),
    },
  })

  expect(db.update).not.toHaveBeenCalled()
  result(null)
  reject('响应丢失')
  result(prior)
  expect(await clone()).toMatchObject(draft)
  expect(db.insert).toHaveBeenCalledOnce()
  result(null)
  reject('创建失败')
  result(null)
  await expect(clone()).rejects.toMatchObject({ message: '创建失败' })
})

it.each([
  ['生成中被删', null],
  ['修订变化', { ...prior, updated_at: 'r2' }],
  ['原文手改', { ...prior, self_evaluation: { content: '手改' } }],
  [
    '栏目内其他属性变化',
    {
      ...prior,
      self_evaluation: { ...snapshot.self_evaluation, hidden: true },
    },
  ],
  ['所有者变化', { ...prior, user_id: 'other' }],
  ['任务已经完成', ready],
])('%s时不覆盖副本', async (_, row) => {
  result(row)
  await expect(apply()).rejects.toThrow('副本已更改')
  expect(db.update).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
})

it('副本已有编辑文档时不能单独改写表单，读取失败也不继续', async () => {
  result(prior)
  result({ document_data: 'edited' })
  await expect(apply()).rejects.toThrow('副本已更改')
  result(prior)
  reject('offline')
  await expect(apply()).rejects.toThrow('读取持久化')
  expect(db.update).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
})

it.each([
  null,
  { ...prior, updated_at: '' },
  { ...prior, derived_status: 'failed' },
  { ...prior, self_evaluation: { content: '用户已修改' } },
])(
  '失败稿重启时回执缺失、状态不符或正文已变，不允许继续改写 %#',
  async (receipt) => {
    result({ ...prior, derived_status: 'failed' })
    result(null)
    result(receipt)
    await expect(clone()).rejects.toThrow('副本已更改')
    expect(db.update).not.toHaveBeenCalled()
    expect(changed).not.toHaveBeenCalled()
  },
)

it.each([
  { ...prior, derived_status: 'failed', updated_at: '' },
  { ...prior, derived_status: 'failed', resume_id: 'other' },
  prior,
])('失败回执缺少有效修订或指向其他任务时不得通知已保存 %#', async (receipt) => {
  result(receipt)

  await expect(variants.markVariantFailed(draft, '超时')).rejects.toThrow(
    '副本已更改',
  )

  expect(changed).not.toHaveBeenCalled()
})

it('重读后仍需检查账户及任务是否有效', async () => {
  db.auth.getSession
    .mockResolvedValueOnce(user())
    .mockResolvedValueOnce(user('other'))

  result(prior)
  result(null)
  await expect(apply()).rejects.toThrow('登录状态已改变')
  result(prior)
  result(null)

  await expect(
    apply(
      vi.fn(() => {
        throw new Error('任务已取消')
      }),
    ),
  ).rejects.toThrow('任务已取消')

  expect(db.update).not.toHaveBeenCalled()
})

it('只写变更栏目，正文与完成状态共享修订条件和实际回执', async () => {
  result(prior)
  result(null)
  result(ready)
  expect(await apply()).toEqual({ metadata, revision: 'r2' })

  expect(db.update).toHaveBeenCalledExactlyOnceWith({
    self_evaluation: ready.self_evaluation,
    derived_status: 'ready',
    derived_metadata: metadata,
  })

  for (const [field, value] of Object.entries({
    resume_id: copy,
    user_id: 'owner',
    parent_resume_id: 'original',
    updated_at: 'r1',
    derived_status: 'generating',
  }))
    expect(db.eq).toHaveBeenCalledWith(field, value)
  expect(changed.mock.calls).toEqual([[copy]])
  expect(snapshot.self_evaluation.content).toBe('原文')
})

it.each([
  null,
  prior,
  { ...ready, self_evaluation: { content: '手改' } },
  { ...ready, derived_metadata: { ...metadata, matchRate: 0 } },
])('未收到正确的落库回执不报告完成 %#', async (row) => {
  result(prior)
  result(null)
  result(row)
  await expect(apply()).rejects.toThrow('副本已更改')
  expect(changed).not.toHaveBeenCalled()
})

it('标记完成失败无法单独提交正文，未知结果不能把已完成副本退回失败', async () => {
  result(prior)
  result(null)
  reject('完成失败')
  await expect(apply()).rejects.toMatchObject({ message: '完成失败' })
  result(null)

  await expect(variants.markVariantFailed(draft, '超时')).rejects.toThrow(
    '副本已更改',
  )

  expect(db.eq).toHaveBeenCalledWith('derived_status', 'generating')
  expect(db.eq).toHaveBeenCalledWith('updated_at', 'r1')
  expect(changed).not.toHaveBeenCalled()
})

it('失败原因截断到 200 字，丢弃绑定实际失败回执的修订', async () => {
  result({ ...prior, derived_status: 'failed', updated_at: 'r2' })

  const revision = await variants.markVariantFailed(draft, '错'.repeat(220))
  const failed = { ...draft, revision, status: 'failed' as const }

  expect(revision).toBe('r2')

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith('transition_resume_variant', {
    p_resume_id: copy,
    p_revision: 'r1',
    p_status: 'failed',
    p_description: '派生失败：' + '错'.repeat(200),
    p_metadata: null,
  })

  result([{ id: copy, status: 'removed' }])
  await variants.deleteDraftVariant(failed)

  expect(db.rpc).toHaveBeenLastCalledWith('delete_confirmed_resumes', {
    p_owner: 'owner',
    p_targets: [
      {
        id: copy,
        revision: 'r2',
        draft: { status: 'failed', parentResumeId: 'original' },
      },
    ],
  })

  expect(changed.mock.calls).toEqual([[copy], [copy]])
  changed.mockClear()

  for (const attempt of [
    () => variants.markVariantFailed(draft, '失败'),
    () => variants.deleteDraftVariant(failed),
  ]) {
    reject('数据库失败')
    await expect(attempt()).rejects.toMatchObject({ message: '数据库失败' })
  }

  expect(changed).not.toHaveBeenCalled()
})

it('只有本次任务的完成回执可丢弃云端结果，旧修订不能误删', async () => {
  const target = { ...draft, revision: 'r2', status: 'ready' as const }

  await expect(
    variants.deleteDraftVariant({ ...target, ownerId: 'other' }),
  ).rejects.toThrow('登录状态已改变')

  await expect(
    variants.deleteDraftVariant({ ...target, ownerId: undefined }),
  ).rejects.toThrow('副本已更改')

  expect(db.rpc).not.toHaveBeenCalled()

  result([{ id: copy, status: 'changed' }])

  await expect(variants.deleteDraftVariant(target)).rejects.toThrow(
    '副本已更改',
  )

  reject('busy', { code: '55P03' })
  await expect(variants.deleteDraftVariant(target)).rejects.toThrow('正在更新')
  expect(changed).not.toHaveBeenCalled()

  result([{ id: copy, status: 'removed' }])
  await variants.deleteDraftVariant(target)

  expect(db.rpc).toHaveBeenLastCalledWith('delete_confirmed_resumes', {
    p_owner: 'owner',
    p_targets: [
      {
        id: copy,
        revision: 'r2',
        draft: { status: 'ready', parentResumeId: 'original' },
      },
    ],
  })

  expect(changed).toHaveBeenCalledExactlyOnceWith(copy)
})

it.each([null, { ...prior, derived_status: 'failed' }])(
  '查询副本期间任务取消或已切回同一账户，不能发起插入或恢复 %#',
  async (found) => {
    let active = true
    let release!: () => void

    const delayed = new Promise<void>((resolve) => {
      release = resolve
    })

    resolveRequest.mockImplementationOnce(async () => {
      await delayed

      return { data: found, error: null }
    })

    const pending = variants.cloneResumeAsDraft({
      ...args,
      assertCurrent() {
        if (!active) throw new Error('任务已失效')
      },
    })

    await vi.waitFor(() => expect(resolveRequest).toHaveBeenCalledOnce())
    active = false
    release()
    await expect(pending).rejects.toThrow('任务已失效')
    expect(db.insert).not.toHaveBeenCalled()
    expect(db.rpc).not.toHaveBeenCalled()
    expect(db.update).not.toHaveBeenCalled()
  },
)

it('失败副本已打开并建过编辑文档，同号重试不能把旧副本留在生成中', async () => {
  result({ ...prior, derived_status: 'failed' })
  result({ document_data: '已落库' })
  await expect(clone()).rejects.toThrow('副本已更改')

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith(
    'get_automerge_snapshot',
    { p_resume_id: copy, p_user_id: 'owner' },
    { get: true },
  )

  expect(db.update).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
})
