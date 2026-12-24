import type { DerivedStatus } from '@/modules/resume/contracts/schema/variant/types'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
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
    // 与数据库的 left(text, n) 一样按码点截取，避免截断表情。
    jdSnippet:
      row.jd_excerpt == null
        ? null
        : Array.from(row.jd_excerpt).slice(0, excerptLength).join(''),
    matchRate: row.match_rate,
    children: [],
  }
}

async function readParentNode(owner: string, id: string) {
  const { data, error } = await supabase
    .from('resume_config')
    .select(LINEAGE_SELECTOR)
    .eq('user_id', owner)
    .eq('resume_id', id)
    .maybeSingle<RawNode>()

  if (error) {
    throw error
  }

  return data
}

export const readCloudResumeTree: ReadResumeTree = async (
  currentResumeId,
  { maxDepth, excerptLength },
) => {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登陆')
  }

  const visited = new Set<string>()
  let walker: string | null = currentResumeId
  let rootRow: RawNode | null = null

  while (walker && !visited.has(walker)) {
    visited.add(walker)

    const data = await readParentNode(user.id, walker)

    // 查不到行（如协作者受 RLS 限制读不到所有者的 resume_config）：返回仅含当前节点的最小血缘，
    // 避免 .single() 的 0 行 406 报错在控制台刷红，同时血缘按钮已在协作者场景禁用。
    if (!data) {
      break
    }

    rootRow = data

    if (!rootRow.parent_resume_id) {
      break
    }

    walker = rootRow.parent_resume_id
  }

  if (!rootRow) {
    return {
      resumeId: currentResumeId,
      displayName: '未命名简历',
      derivedStatus: null,
      generatedAt: null,
      jdSnippet: null,
      matchRate: null,
      children: [],
    }
  }

  const root = toTreeNode(rootRow, excerptLength)
  let queue: ResumeLineageEntry[] = [root]
  const seen = new Set<string>([root.resumeId])
  let bfsDepth = 0

  while (queue.length > 0 && bfsDepth < maxDepth) {
    const layerIds = queue.map((n) => n.resumeId)

    const { data, error } = await supabase
      .from('resume_config')
      .select(LINEAGE_SELECTOR)
      .eq('user_id', user.id)
      .in('parent_resume_id', layerIds)
      .overrideTypes<RawNode[], { merge: false }>()

    if (error) {
      throw error
    }

    const rows = data ?? []
    const nextLayer: ResumeLineageEntry[] = []

    for (const row of rows) {
      if (seen.has(row.resume_id)) continue

      seen.add(row.resume_id)

      const child = toTreeNode(row, excerptLength)
      const parent = queue.find((p) => p.resumeId === row.parent_resume_id)

      parent?.children.push(child)
      nextLayer.push(child)
    }

    queue = nextLayer
    bfsDepth += 1
  }

  return root
}
