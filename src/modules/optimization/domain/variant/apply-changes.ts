import type { DraftBody } from '@/modules/resume/contracts/variant-draft'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type {
  VariantChange,
  VariantMetadata,
} from '@/modules/resume/contracts/schema/variant/types'
import { resolveVariantTarget } from '@/modules/resume/contracts/variant-target'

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
