import supabase from '@/lib/transport/supabase/client'
import type { ExperienceSourceRelation } from '../../contracts/types'

const PAGE_SIZE = 200

export async function readSourceCatalogPage(
  ownerId: string,
  conversationId: string | null,
  after?: string,
) {
  let query = supabase
    .from('experience_sources')
    .select('id,name,current_version_id,updated_at')
    .eq('owner_id', ownerId)
    .eq('status', 'ready')
    .order('id')
    .limit(PAGE_SIZE)

  query = conversationId
    ? query.eq('conversation_id', conversationId)
    : query.is('conversation_id', null)

  if (after) query = query.gt('id', after)

  const { data, error } = await query

  if (error) throw error

  const sources: ExperienceSourceRelation[] = []

  for (const source of data) {
    if (source.current_version_id)
      sources.push({
        sourceId: source.id,
        name: source.name,
        versionId: source.current_version_id,
        currentVersionId: source.current_version_id,
        updatedAt: source.updated_at,
      })
  }

  // 用原始页判断下一游标，未绑定版本的条目同样占用查询行数。
  return {
    sources,
    next: data.length < PAGE_SIZE ? undefined : data[data.length - 1].id,
  }
}
