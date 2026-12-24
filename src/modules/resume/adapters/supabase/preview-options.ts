import supabase from '@/lib/transport/supabase/client'
import { RESUME_RENDER_SELECTOR } from '@/modules/resume/contracts/persisted-fields'
import { readOwnedResumeRow } from './read-owned-row'

const fields = `resume_id,display_name,updated_at,${RESUME_RENDER_SELECTOR}`

export function readResumePreview(id: string, owner: string) {
  return readOwnedResumeRow(id, owner, fields)
}

export async function readLatestResumePreview(owner: string) {
  const { data, error } = await supabase
    .from('resume_config')
    .select(fields)
    .eq('user_id', owner)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
    .overrideTypes<Record<string, unknown>, { merge: false }>()

  if (error) throw error

  return data
}

export async function listRecentResumeOptions(ownerId: string, limit: number) {
  const { data, error } = await supabase
    .from('resume_config')
    .select('resume_id,display_name')
    .eq('user_id', ownerId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit)

  if (error) throw error

  return data
}
