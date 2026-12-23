import type { ReadResumeTree } from '@/modules/resume/contracts/lineage'
import type { VariantLineage } from '../../contracts/variant-lineage'

const MAX_VARIANT_TREE_DEPTH = 5

export function bindVariantTree(read: ReadResumeTree) {
  return async function fetchVariantTree(
    currentId: string,
  ): Promise<VariantLineage> {
    const root = await read(currentId, {
      maxDepth: MAX_VARIANT_TREE_DEPTH,
      excerptLength: 80,
    })

    return { root, currentId }
  }
}
