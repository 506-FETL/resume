import { findResumeRoot, jdExcerpt } from '../../application/lineage'
import { assertDerivationAllowed } from '../../domain/variant/draft'
import type {
  ResumeLineageEntry,
  ReadResumeTree,
} from '@/modules/resume/contracts/lineage'
import type { OfflineResumeRecord } from './storage/database'
import { openResumeRead } from './read-model'

export async function assertOfflineDerivation(id: string) {
  const { store } = await openResumeRead()
  const { source, depth } = await findResumeRoot(id, (key) => store.get(key))

  assertDerivationAllowed(source, depth)
}

// 根节点需要向上走完整条父链，返回的子树只读取指定深度。
export const readOfflineResumeTree: ReadResumeTree = async (
  currentResumeId,
  { maxDepth, excerptLength },
) => {
  const tx = await openResumeRead()

  const { root } = await findResumeRoot(currentResumeId, (id) =>
    tx.store.get(id),
  )

  const childrenByParent = tx.store.index('parent_resume_id')

  async function build(
    record: OfflineResumeRecord,
    depth: number,
  ): Promise<ResumeLineageEntry> {
    const children =
      depth < maxDepth ? await childrenByParent.getAll(record.resume_id) : []

    return {
      resumeId: record.resume_id,
      displayName: record.display_name,
      derivedStatus: record.derived_status ?? null,
      generatedAt: record.derived_metadata?.generatedAt ?? null,
      jdSnippet: jdExcerpt(record.linked_jd_text, excerptLength),
      matchRate: record.derived_metadata?.matchRate ?? null,
      children: await Promise.all(
        children.map((child) => build(child, depth + 1)),
      ),
    }
  }

  const tree = await build(root, 0)

  await tx.done

  return tree
}
