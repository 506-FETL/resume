import { MAX_VARIANT_DEPTH } from '../../contracts/variant-draft'
import type {
  ResumeLineageEntry,
  ReadResumeTree,
} from '@/modules/resume/contracts/lineage'
import type { OfflineResumeRecord } from './storage/database'
import { openResumeRead } from './read-model'

type ReadRecord = (id: string) => Promise<OfflineResumeRecord | undefined>

async function findRoot(id: string, read: ReadRecord, deriving = false) {
  const seen = new Set<string>()
  let current = await read(id)

  if (!current) throw new Error('源简历不存在')
  if (deriving && current.derived_status && current.derived_status !== 'ready')
    throw new Error('源简历尚未生成成功，请选择已完成的简历。')

  while (current.parent_resume_id) {
    seen.add(current.resume_id)

    if (seen.has(current.parent_resume_id))
      throw new Error('简历派生关系存在循环，请核对源简历。')

    const parent = await read(current.parent_resume_id)

    // 本地旧记录在删除父稿后可能仍有旧 ID。事务明确读到不存在时视为独立根稿。
    if (!parent) break
    if (deriving && seen.size >= MAX_VARIANT_DEPTH)
      throw new Error('已达到派生层级上限，请基于原始简历派生。')

    current = parent
  }

  return current
}

export async function assertOfflineDerivation(id: string, read?: ReadRecord) {
  const lookup = read ?? (await openResumeRead()).store

  await findRoot(
    id,
    typeof lookup === 'function' ? lookup : (key) => lookup.get(key),
    true,
  )
}

// 根节点需要向上走完整条父链，返回的子树只读取指定深度。
export const readOfflineResumeTree: ReadResumeTree = async (
  currentResumeId,
  { maxDepth, excerptLength },
) => {
  const tx = await openResumeRead()
  const root = await findRoot(currentResumeId, (id) => tx.store.get(id))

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
