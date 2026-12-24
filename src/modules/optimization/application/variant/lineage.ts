import type { ReadResumeTree } from '@/modules/resume/contracts/lineage'
import type { VariantLineage } from '../../contracts/variant-lineage'

import { MAX_VARIANT_DEPTH } from '@/modules/resume/contracts/variant-draft'

export function bindVariantTree(read: ReadResumeTree) {
  return async function fetchVariantTree(
    currentId: string,
  ): Promise<VariantLineage> {
    const root = await read(currentId, {
      maxDepth: MAX_VARIANT_DEPTH,
      excerptLength: 80,
    })

    return { root, currentId }
  }
}
