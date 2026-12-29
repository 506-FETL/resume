import { notifyResumeReadChanged } from '../../application/read-events'
import {
  applyDraftChanges,
  planDraftReuse,
  type RewritePlan,
} from '../../domain/variant/apply-changes'
import {
  assertDraftBody,
  assertDraftIdentity,
  assertFailedRevision,
  assertPendingDraft,
  DraftConflict,
  initialVariantFields,
  type DraftBody,
  type DraftRemoval,
  type DraftRevision,
  type VariantDraft,
} from '../../domain/variant/draft'
import { assertOfflineDerivation } from './lineage'
import { getDB, type OfflineResumeRecord } from './storage/database'
import { applyOfflineChanges } from './storage/legacy-fields'
import { hydrateOfflineResumeData } from './appearance'
import { generateResumeId, nextRevision } from './mutations'

export async function cloneOfflineResumeAsDraft(args: {
  parentResumeId: string
  parentSnapshot: DraftBody
  assertCurrent: () => void
  jdText: string
  keywords: string[]
  summary?: string
  retryRevision?: string
  retryAttemptId?: string
  draftId?: string
}): Promise<VariantDraft> {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const parent = await tx.store.get(args.parentResumeId)

  if (!parent) throw new Error('源简历不存在')

  await assertOfflineDerivation(args.parentResumeId, (id) =>
    id === args.parentResumeId ? Promise.resolve(parent) : tx.store.get(id),
  )

  const source = hydrateOfflineResumeData(parent.data)
  const draftId = args.draftId ?? generateResumeId()
  const prior = await tx.store.get(draftId)

  const intent = {
    draftId,
    parentResumeId: args.parentResumeId,
    jdText: args.jdText,
  }

  const now = new Date()

  const fields = initialVariantFields(
    args,
    parent.display_name,
    args.parentResumeId,
    now,
  )

  assertDraftBody(source, args.parentSnapshot)

  if (args.retryRevision !== undefined)
    assertFailedRevision(prior, args.retryRevision)

  let row: OfflineResumeRecord

  if (prior) {
    assertDraftIdentity(intent, prior)

    const draft = {
      ...intent,
      snapshot: prior.data,
      revision: prior.updated_at,
    }

    const reuse = planDraftReuse(
      source,
      draft.snapshot,
      prior.derived_status,
      prior.derived_metadata,
    )

    if (reuse.kind !== 'retry') {
      await tx.done

      return reuse.kind === 'completed'
        ? { ...draft, completed: reuse.completed }
        : draft
    }

    row = {
      ...prior,
      derived_status: 'generating',
      derived_metadata: fields.derived_metadata,
      description: fields.description,
      updated_at: nextRevision(prior.updated_at),
    }
  } else {
    row = {
      ...fields,
      resume_id: draftId,
      type: parent.type,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      data: source,
    }
  }

  args.assertCurrent()
  await tx.store.put(row)
  await tx.done
  notifyResumeReadChanged(draftId)

  return { ...intent, snapshot: row.data, revision: row.updated_at }
}

export async function applyOfflineVariantChanges(
  draft: VariantDraft,
  plan: RewritePlan,
  assertCurrent: () => void,
) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const row = await tx.store.get(draft.draftId)

  assertPendingDraft(row, draft)
  assertDraftIdentity(draft, row)
  assertDraftBody(row.data, draft.snapshot)
  await assertOfflineDerivation(draft.parentResumeId, (id) => tx.store.get(id))

  const { snapshot, metadata } = applyDraftChanges(row.data, plan)

  const changes = Object.fromEntries(
    plan.changes
      .filter(({ before, after }) => before !== after)
      .map(({ section }) => [section, snapshot[section]]),
  )

  assertCurrent()

  const revision = nextRevision(row.updated_at)

  await tx.store.put({
    ...row,
    data: applyOfflineChanges(row.data, changes),
    derived_metadata: metadata,
    derived_status: 'ready',
    updated_at: revision,
  })

  await tx.done
  notifyResumeReadChanged(draft.draftId)

  return { metadata, revision }
}

export async function markOfflineVariantFailed(
  draft: DraftRevision,
  message: string,
) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const row = await tx.store.get(draft.draftId)

  assertPendingDraft(row, draft)

  const revision = nextRevision(row.updated_at)

  await tx.store.put({
    ...row,
    derived_status: 'failed',
    description: `派生失败：${message.slice(0, 200)}`,
    updated_at: revision,
  })

  await tx.done
  notifyResumeReadChanged(draft.draftId)

  return revision
}

export async function deleteOfflineDraftVariant(target: DraftRemoval) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const row = await tx.store.get(target.draftId)

  if (
    !row ||
    !target.revision ||
    row.updated_at !== target.revision ||
    row.derived_status !== target.status ||
    (row.parent_resume_id ?? null) !== target.parentResumeId ||
    (target.status === 'ready' && !target.parentResumeId)
  )
    throw new DraftConflict()

  if (await tx.store.index('parent_resume_id').count(target.draftId))
    throw new DraftConflict()

  await tx.store.delete(target.draftId)
  await tx.done
  notifyResumeReadChanged(target.draftId)
}
