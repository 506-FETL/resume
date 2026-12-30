import { isOfflineResumeId } from '../contracts/identity'
import type { ReadResumeTree } from '../contracts/lineage'

export const readResumeTree: ReadResumeTree = async (id, limits) => {
  if (isOfflineResumeId(id)) {
    const { readOfflineResumeTree } =
      await import('../adapters/indexeddb/lineage')

    return readOfflineResumeTree(id, limits)
  }

  const { readCloudResumeTree } = await import('../adapters/supabase/lineage')

  return readCloudResumeTree(id, limits)
}

export async function assertCanDerive(id: string) {
  if (isOfflineResumeId(id)) {
    const { assertOfflineDerivation } =
      await import('../adapters/indexeddb/lineage')

    return assertOfflineDerivation(id)
  }

  const { assertCloudDerivation } = await import('../adapters/supabase/lineage')

  return assertCloudDerivation(id)
}
