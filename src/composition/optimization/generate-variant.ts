import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'
import { generateVariant } from '@/modules/optimization/application/variant/generate'
import type { DraftPort } from '@/modules/optimization/application/variant/ports'
import type { createStructuredRequests } from '@/modules/optimization/application/structured'
import type {
  GenerateVariantArgs,
  GenerationScope,
} from '@/modules/optimization/contracts/variant'
import {
  derivedEvidence,
  flushPendingEvidence,
} from '@/composition/optimization/evidence'
import {
  completeDerivedPreparation,
  loadPreparation,
  reserveDerivedPreparationId,
  updatePreparation,
} from '@/modules/optimization/adapters/preparation/storage'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getOfflineResumeById } from '@/modules/resume/public/offline-reads'
import {
  applyOfflineVariantChanges,
  cloneOfflineResumeAsDraft,
} from '@/modules/resume/public/local-drafts'
import {
  applyVariantChanges,
  readCloudVariantParent,
  cloneResumeAsDraft,
} from '@/composition/resume/drafts/cloud-drafts'
import { assertCloudDerivation } from '@/modules/resume/public/lineage'
import { assertOfflineDerivation } from '@/modules/resume/public/offline-lineage'
import { readVariantModel } from '@/modules/optimization/adapters/variant-timeout'

const draftStore: DraftPort = {
  assertCanDerive(id) {
    return isOfflineResumeId(id)
      ? assertOfflineDerivation(id)
      : assertCloudDerivation(id)
  },
  async readParent(id) {
    if (isOfflineResumeId(id)) {
      const record = await getOfflineResumeById(resolveTemplateBinding, id)

      if (!record) return

      return {
        mode: 'offline',
        snapshot: record.data,
        metadata: record.derived_metadata,
      }
    }

    const source = await readCloudVariantParent(resolveTemplateBinding, id)

    if (source) return { mode: 'cloud', ...source }
  },
  async clone({ source, parentResumeId, ownerId, ...details }) {
    if (source.mode === 'offline')
      return cloneOfflineResumeAsDraft({
        ...details,
        parentResumeId,
        parentSnapshot: source.snapshot,
      })

    if (!ownerId) throw new Error('请先登录')

    return cloneResumeAsDraft({
      ...details,
      expectedOwner: ownerId,
      parent: {
        ...source.snapshot,
        resume_id: parentResumeId,
        display_name: source.displayName,
      },
    })
  },
  apply(draft, plan, assertCurrent) {
    const apply = isOfflineResumeId(draft.draftId)
      ? applyOfflineVariantChanges
      : applyVariantChanges

    return apply(draft, plan, assertCurrent)
  },
}

type Model = Pick<
  ReturnType<typeof createStructuredRequests>,
  'runJdVariantParse' | 'runJdVariantRewrite'
>

export function runGeneration(
  args: GenerateVariantArgs,
  scope: GenerationScope,
  model: Model,
) {
  return generateVariant(args, scope, {
    drafts: draftStore,
    preparation: {
      flush: flushPendingEvidence,
      load: loadPreparation,
      reserve: reserveDerivedPreparationId,
      update: updatePreparation,
      derive: derivedEvidence,
      release: completeDerivedPreparation,
    },
    model: {
      async parse(text, emit) {
        const { content } = await readVariantModel(
          scope.signal,
          (abortController) =>
            model.runJdVariantParse(text, emit, { abortController }),
        )

        return content
      },
      async rewrite(input, emit) {
        const { content } = await readVariantModel(
          scope.signal,
          (abortController) =>
            model.runJdVariantRewrite(input, emit, { abortController }),
        )

        return content
      },
    },
    now: () => new Date().toISOString(),
  })
}
