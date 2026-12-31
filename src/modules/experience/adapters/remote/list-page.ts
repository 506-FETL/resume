import supabase from '@/lib/transport/supabase/client'
import type { ExperienceSource } from '../../contracts/types'

export async function listArchivePage(
  query: string,
  offset: number,
  kind?: 'files' | 'paste',
) {
  const { data, error } = await supabase
    .rpc('list_experience_sources', {
      p_query: query.trim(),
      p_offset: offset,
      p_kind: kind ?? null,
    })
    .single<{ items: ExperienceSource[]; total: number }>()

  if (error || !data) throw new Error('职业档案暂时无法读取，请重试。')

  return { ...data, hasMore: offset + data.items.length < data.total }
}
