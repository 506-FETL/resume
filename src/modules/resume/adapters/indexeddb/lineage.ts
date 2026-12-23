import type {
  ResumeLineageEntry,
  ReadResumeTree,
} from '@/modules/resume/contracts/lineage'
import type { OfflineResumeRecord } from './storage/database'
import { openResumeRead } from './read-model'

// 根节点需要向上走完整条父链，返回的子树只读取指定深度。
export const readOfflineResumeTree: ReadResumeTree = async (
  currentResumeId,
  { maxDepth, excerptLength },
) => {
  const tx = await openResumeRead()
  const ancestors = new Set<string>()
  let id = currentResumeId
  let root: OfflineResumeRecord

  while (true) {
    const record = await tx.store.get(id)

    if (!record) throw new Error('简历节点不存在')

    ancestors.add(id)
    root = record

    if (!record.parent_resume_id || ancestors.has(record.parent_resume_id))
      break

    id = record.parent_resume_id
  }

  const childrenByParent = tx.store.index('parent_resume_id')
  const seen = new Set<string>([root.resume_id])

  async function build(
    record: OfflineResumeRecord,
    depth: number,
  ): Promise<ResumeLineageEntry> {
    const childRecords =
      depth < maxDepth ? await childrenByParent.getAll(record.resume_id) : []

    const children = childRecords.filter((child) => !seen.has(child.resume_id))

    for (const child of children) seen.add(child.resume_id)

    return {
      resumeId: record.resume_id,
      displayName: record.display_name,
      derivedStatus: record.derived_status ?? null,
      generatedAt: record.derived_metadata?.generatedAt ?? null,
      jdSnippet: record.linked_jd_text?.slice(0, excerptLength) ?? null,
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
