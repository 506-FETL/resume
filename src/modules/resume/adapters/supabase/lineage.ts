import { findResumeRoot, jdExcerpt } from '../../application/lineage'
import type { DerivedStatus } from '@/modules/resume/contracts/schema/variant/types'
import supabase from '@/lib/transport/supabase/client'
import type {
  ReadResumeTree,
  ResumeLineageEntry,
} from '../../contracts/lineage'

interface RawNode {
  resume_id: string
  parent_resume_id: string | null
  display_name: string | null
  derived_status: DerivedStatus | null
  generated_at: string | null
  match_rate: number | null
  jd_excerpt: string | null
}

const LINEAGE_SELECTOR =
  'resume_id,parent_resume_id,display_name,derived_status,generated_at:derived_metadata->>generatedAt,match_rate:derived_metadata->matchRate,jd_excerpt:resume_jd_excerpt'

export async function assertCloudDerivation(id: string) {
  const { error } = await supabase.rpc('assert_resume_derivation', {
    p_parent: id,
  })

  if (error?.message === 'variant_depth_limit')
    throw new Error('已达到派生层级上限，请基于原始简历派生。')
  if (error)
    throw new Error('暂时无法核实简历的派生关系，请重新读取后再试。', {
      cause: error,
    })
}

function toTreeNode(row: RawNode, excerptLength: number): ResumeLineageEntry {
  return {
    resumeId: row.resume_id,
    displayName: row.display_name ?? '未命名简历',
    derivedStatus: row.derived_status,
    generatedAt: row.generated_at,
    jdSnippet: jdExcerpt(row.jd_excerpt, excerptLength),
    matchRate: row.match_rate,
    children: [],
  }
}

async function readParentNode(id: string) {
  const { data, error } = await supabase
    .from('resume_config')
    .select(LINEAGE_SELECTOR)
    .eq('resume_id', id)
    .maybeSingle<RawNode>()

  if (error) throw error

  return data
}

export const readCloudResumeTree: ReadResumeTree = async (
  currentResumeId,
  { maxDepth, excerptLength },
) => {
  const { root: rootRow } = await findResumeRoot(
    currentResumeId,
    readParentNode,
  )

  const root = toTreeNode(rootRow, excerptLength)
  let queue: ResumeLineageEntry[] = [root]

  for (let depth = 0; queue.length && depth < maxDepth; depth++) {
    const layerIds = queue.map((n) => n.resumeId)

    const { data, error } = await supabase
      .from('resume_config')
      .select(LINEAGE_SELECTOR)
      .in('parent_resume_id', layerIds)
      .overrideTypes<RawNode[], { merge: false }>()

    if (error) throw error

    if (!Array.isArray(data)) throw new Error('派生简历列表返回格式异常')

    const nextLayer: ResumeLineageEntry[] = []

    for (const row of data) {
      const child = toTreeNode(row, excerptLength)
      const parent = queue.find((p) => p.resumeId === row.parent_resume_id)

      parent?.children.push(child)
      nextLayer.push(child)
    }

    queue = nextLayer
  }

  return root
}
