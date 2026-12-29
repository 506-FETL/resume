import { deleteOwnedResumes } from './deletion'
import { resumeChanges } from '../../application/changes'
import { notifyResumeReadChanged } from '../../application/read-events'
import { RESUME_PERSISTED_SELECTOR } from '../../contracts/persisted-fields'
import type { CloudDraftBody } from '../../contracts/variant-draft'
import type { VariantPersistedFields } from '../../contracts/schema/variant/types'
import {
  applyDraftChanges,
  confirmCompletedDraft,
  planDraftReuse,
  type RewritePlan,
} from '../../domain/variant/apply-changes'
import {
  assertDraftIdentity,
  assertFailedRevision,
  assertPendingDraft,
  assertDraftBody,
  DraftConflict,
  initialVariantFields,
  type DraftIdentity,
  type DraftRemoval,
  type DraftRevision,
  type VariantDraft,
} from '../../domain/variant/draft'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { readAutomergeSnapshot } from '../automerge/document/read-snapshot'
import { readRenderedSnapshot, renderFields } from './render-record'

interface DraftRow extends VariantPersistedFields, Record<string, unknown> {
  resume_id: string
  user_id: string
  updated_at: string
}

const SELECTOR = `resume_id,user_id,updated_at,${RESUME_PERSISTED_SELECTOR}`

async function requireOwner(expected?: string) {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')
  if (expected && user.id !== expected) throw new Error('登录状态已改变')

  return user.id
}

async function findDraft(owner: string, id: string) {
  const { data, error } = await supabase
    .from('resume_config')
    .select(SELECTOR)
    .eq('user_id', owner)
    .eq('resume_id', id)
    .maybeSingle()
    .overrideTypes<DraftRow | null, { merge: false }>()

  if (error) throw error

  return data
}

// 空编辑文档也可能已经持久化，表单修订无法反映这次初始化。
async function assertNoDocument(draftId: string, owner: string) {
  const document = await readAutomergeSnapshot(draftId, owner)

  if (document?.document_data != null) throw new DraftConflict()
}

function requireDraft(
  row: DraftRow | null,
  intent: DraftIdentity,
  ownerId: string,
) {
  if (!row || row.user_id !== ownerId) throw new DraftConflict()

  assertDraftIdentity(intent, row)

  return {
    ...intent,
    ownerId,
    revision: row.updated_at,
    snapshot: readRenderedSnapshot(row),
  }
}

export async function cloneResumeAsDraft(args: {
  parent: CloudDraftBody & { resume_id: string; display_name?: string }
  jdText: string
  keywords: string[]
  summary?: string
  retryRevision?: string
  retryAttemptId?: string
  draftId: string
  expectedOwner: string
  assertCurrent: () => void
}): Promise<VariantDraft> {
  const owner = await requireOwner(args.expectedOwner)
  const { draftId, parent, jdText } = args
  const intent = { draftId, parentResumeId: parent.resume_id, jdText }

  const fields = initialVariantFields(
    args,
    parent.display_name ?? '简历',
    parent.resume_id,
    new Date(),
  )

  let prior = await findDraft(owner, draftId)

  await requireOwner(owner)

  // 只有本次重试已提交但未收到回执时，才允许接续生成中的云端副本。
  async function resumeOwnAttempt(row: DraftRow) {
    if (
      !args.retryAttemptId ||
      row.derived_metadata?.retryAttemptId !== args.retryAttemptId
    )
      throw new DraftConflict('in-progress')
    if (row.updated_at === args.retryRevision) throw new DraftConflict()

    const resumed = requireDraft(row, intent, owner)

    assertDraftBody(resumed.snapshot, parent)
    await assertNoDocument(draftId, owner)
    await requireOwner(owner)
    args.assertCurrent()
    notifyResumeReadChanged(draftId)

    return resumed
  }

  if (args.retryRevision !== undefined) {
    if (prior?.derived_status === 'generating') return resumeOwnAttempt(prior)

    assertFailedRevision(prior, args.retryRevision)
  }

  if (!prior) {
    args.assertCurrent()

    const { data, error } = await supabase
      .from('resume_config')
      .insert({
        ...renderFields(parent),
        ...fields,
        resume_id: draftId,
        user_id: owner,
      })
      .select(SELECTOR)
      .single()
      .overrideTypes<DraftRow, { merge: false }>()

    if (!error) {
      const draft = requireDraft(data, intent, owner)

      if (data.derived_status !== 'generating') throw new DraftConflict()

      resumeChanges.publish(owner, 'created')
      notifyResumeReadChanged(draftId)

      return draft
    }

    prior = await findDraft(owner, draftId)

    if (!prior) throw error

    await requireOwner(owner)
  }

  const draft = requireDraft(prior, intent, owner)

  const reuse = planDraftReuse(
    parent,
    draft.snapshot,
    prior.derived_status,
    prior.derived_metadata,
  )

  if (reuse.kind === 'completed') {
    notifyResumeReadChanged(draftId)

    return { ...draft, completed: reuse.completed }
  }
  if (reuse.kind === 'continue') return draft

  args.assertCurrent()

  await assertNoDocument(draftId, owner)
  await requireOwner(owner)
  args.assertCurrent()

  // 重试只恢复任务状态，绝不从父稿重新铺写正文。
  let data: DraftRow | null

  try {
    const receipt = await supabase
      .rpc('transition_resume_variant', {
        p_resume_id: draftId,
        p_revision: draft.revision,
        p_status: 'generating',
        p_description: fields.description,
        p_metadata: fields.derived_metadata,
      })
      .select(SELECTOR)
      .maybeSingle()
      .overrideTypes<DraftRow | null, { merge: false }>()

    if (receipt.error) throw receipt.error

    data = receipt.data
  } catch (error) {
    if (!args.retryAttemptId) throw error

    args.assertCurrent()

    const row = await findDraft(owner, draftId)

    if (row?.derived_status === 'generating') return resumeOwnAttempt(row)

    throw error
  }

  const resumed = requireDraft(data, intent, owner)

  if (data?.derived_status !== 'generating') throw new DraftConflict()

  assertDraftBody(resumed.snapshot, parent)
  notifyResumeReadChanged(draftId)

  return resumed
}

export async function applyVariantChanges(
  draft: VariantDraft,
  plan: RewritePlan,
  assertCurrent: () => void,
) {
  const owner = await requireOwner(draft.ownerId)

  if (owner !== draft.ownerId) throw new Error('登录状态已改变')

  const row = await findDraft(owner, draft.draftId)
  const current = requireDraft(row, draft, owner)

  assertPendingDraft(row, draft)
  assertDraftBody(current.snapshot, draft.snapshot)

  // 老客户端或曾在失败状态打开的副本可能已持久化独立的编辑文档。
  // 此时只改表单会让编辑器继续展示旧内容，保留原副本并交由用户核对。
  await assertNoDocument(draft.draftId, owner)

  const { snapshot, metadata } = applyDraftChanges(current.snapshot, plan)

  const sections = Object.fromEntries(
    [...new Set(plan.changes.map((c) => c.section))].map((section) => [
      section,
      snapshot[section],
    ]),
  )

  await requireOwner(owner)
  assertCurrent()

  // 正文和状态共享同一条带修订条件的更新，避免失败后只留下半份改写。
  const { data, error } = await supabase
    .from('resume_config')
    .update({
      ...sections,
      derived_metadata: metadata,
      derived_status: 'ready',
    })
    .eq('resume_id', draft.draftId)
    .eq('user_id', owner)
    .eq('parent_resume_id', draft.parentResumeId)
    .eq('derived_status', 'generating')
    .eq('updated_at', draft.revision)
    .select(SELECTOR)
    .maybeSingle()
    .overrideTypes<DraftRow | null, { merge: false }>()

  if (error) throw error

  const receipt = requireDraft(data, draft, owner)

  if (data?.derived_status !== 'ready') throw new DraftConflict()

  const confirmed = confirmCompletedDraft(
    current.snapshot,
    receipt.snapshot,
    data.derived_metadata,
    metadata,
  )

  notifyResumeReadChanged(draft.draftId)

  return { metadata: confirmed, revision: receipt.revision }
}

export async function markVariantFailed(
  draft: DraftRevision,
  errorMessage: string,
) {
  const owner = await requireOwner(draft.ownerId)

  if (owner !== draft.ownerId) throw new Error('登录状态已改变')

  const { data, error } = await supabase
    .rpc('transition_resume_variant', {
      p_resume_id: draft.draftId,
      p_revision: draft.revision,
      p_status: 'failed',
      p_description: `派生失败：${errorMessage.slice(0, 200)}`,
      p_metadata: null,
    })
    .select('resume_id,updated_at,derived_status')
    .maybeSingle()

  if (error) throw error
  if (
    data?.resume_id !== draft.draftId ||
    !data.updated_at ||
    data.derived_status !== 'failed'
  )
    throw new DraftConflict()

  notifyResumeReadChanged(draft.draftId)

  return data.updated_at as string
}

export async function deleteDraftVariant(target: DraftRemoval) {
  const owner = await requireOwner(target.ownerId)

  if (
    !target.revision ||
    (target.status === 'ready' && (!target.ownerId || !target.parentResumeId))
  )
    throw new DraftConflict()

  const [result] = await deleteOwnedResumes(owner, [
    {
      id: target.draftId,
      revision: target.revision,
      draft: { status: target.status, parentResumeId: target.parentResumeId },
    },
  ])

  if (result?.status === 'busy')
    throw new Error('岗位副本正在更新，请稍后重试。')
  if (result?.status !== 'removed') throw new DraftConflict()
}
