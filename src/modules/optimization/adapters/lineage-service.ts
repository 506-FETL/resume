import { readResumeTree } from '@/modules/resume/adapters/lineage'
import { MAX_VARIANT_DEPTH } from '@/modules/resume/contracts/variant-draft'

export async function fetchVariantTree(currentId: string) {
  const root = await readResumeTree(currentId, {
    maxDepth: MAX_VARIANT_DEPTH,
    excerptLength: 80,
  })

  return { root, currentId }
}
