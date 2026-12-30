import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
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
} from '@/modules/optimization/adapters/evidence-service'
import {
  loadPreparation,
  updatePreparation,
} from '@/modules/optimization/adapters/preparation/storage'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getOfflineResumeById } from '@/modules/resume/adapters/indexeddb/queries'
import { saveOfflineVariant } from '@/modules/resume/adapters/indexeddb/variants'
import {
  readCloudVariantParent,
  saveCloudVariant,
} from '@/modules/resume/adapters/supabase/cloud-drafts'
import { assertCanDerive } from '@/modules/resume/adapters/lineage'
import { readVariantModel } from '@/modules/optimization/adapters/variant-timeout'

const draftStore: DraftPort = {
  assertCanDerive,
  async readParent(id) {
    if (isOfflineResumeId(id)) {
      const record = await getOfflineResumeById(resolveTemplateBinding, id)

      if (!record) return

      return {
        mode: 'offline',
        displayName: record.display_name,
        snapshot: record.data,
        metadata: record.derived_metadata,
      }
    }

    const source = await readCloudVariantParent(id)

    if (source) return { mode: 'cloud', ...source }
  },
  save(input, ownerId, assertCurrent) {
    return isOfflineResumeId(input.parent_resume_id)
      ? saveOfflineVariant(input, assertCurrent)
      : saveCloudVariant(input, ownerId, assertCurrent)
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
      update: updatePreparation,
      derive: derivedEvidence,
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
