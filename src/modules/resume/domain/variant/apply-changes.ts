import { stableSerialize } from '../history/snapshot'
import { assertDraftBody, DraftConflict, type DraftBody } from './draft'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type {
  DerivedStatus,
  VariantChange,
  VariantMetadata,
} from '@/modules/resume/contracts/schema/variant/types'
import { resolveVariantTarget } from '../../contracts/variant-target'

export function applyVariantChange<
  T extends PersistedResumeSnapshot | Partial<PersistedResumeSnapshot>,
>(snapshot: T, change: VariantChange): T {
  const { mapping, current, target, targetIndex, items } = resolveVariantTarget(
    snapshot,
    change,
  )

  if (change.before === change.after) {
    return snapshot
  }

  const updated = { ...target, [mapping.snapshotField]: change.after }

  const nextSection = mapping.collection
    ? {
        ...current,
        items: (items as unknown[]).map((item, index) =>
          index === targetIndex ? updated : item,
        ),
      }
    : updated

  return { ...snapshot, [change.section]: nextSection }
}

export interface RewritePlan {
  changes: VariantChange[]
  keywords: string[]
  generatedAt: string
  matchRate: (keywords: string[], snapshot: DraftBody) => number
}

export function applyDraftChanges(current: DraftBody, plan: RewritePlan) {
  const snapshot = plan.changes.reduce(applyVariantChange<DraftBody>, current)

  const metadata: VariantMetadata = {
    changes: plan.changes,
    keywords: plan.keywords,
    generatedAt: plan.generatedAt,
    matchRate: plan.matchRate(plan.keywords, snapshot),
  }

  return { snapshot, metadata }
}

// 网络响应丢失后的重试只核对已保存结果，不再写回整份副本。
export function confirmCompletedDraft(
  parent: DraftBody,
  current: DraftBody,
  metadata?: VariantMetadata | null,
  expected?: VariantMetadata,
) {
  if (
    !metadata?.changes?.length ||
    (expected && stableSerialize(metadata) !== stableSerialize(expected))
  )
    throw new DraftConflict()

  try {
    assertDraftBody(
      current,
      metadata.changes.reduce(applyVariantChange<DraftBody>, parent),
    )
  } catch {
    throw new DraftConflict()
  }

  return metadata
}

// 只重试失败且正文仍与源稿相同的副本。已完成的副本按原修改核实。
export function planDraftReuse(
  parent: DraftBody,
  snapshot: DraftBody,
  status: DerivedStatus | null | undefined,
  metadata?: VariantMetadata | null,
) {
  if (status === 'ready')
    return {
      kind: 'completed',
      completed: confirmCompletedDraft(parent, snapshot, metadata),
    } as const

  // 普通定制也可能命中正在被另一窗口明确重试的旧预留。
  if (status === 'generating' && metadata?.retryAttemptId)
    throw new DraftConflict('in-progress')

  assertDraftBody(snapshot, parent)

  if (status === 'generating') return { kind: 'continue' } as const
  if (status === 'failed') return { kind: 'retry' } as const

  throw new DraftConflict()
}
