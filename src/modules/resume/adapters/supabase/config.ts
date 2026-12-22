import { notifyWorkspaceChanges } from '@/modules/workspace/adapters/changes'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/domain/identity'
import supabase from '@/lib/transport/supabase/client'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'

export async function updateResumeLibraryMeta(
  resumeId: string,
  fields: { display_name?: string | null; description?: string | null },
) {
  const userId = await getResumeOwnerId(resumeId)

  const { data, error } = await supabase
    .from('resume_config')
    .update(fields)
    .eq('resume_id', resumeId)
    .eq('user_id', userId)
    .select('display_name,description,updated_at')
    .single()

  if (error) throw error

  if ('display_name' in fields) notifyWorkspaceChanges(userId, 'versions')

  notifyResumeReadChanged(resumeId)

  return data
}

async function getResumeOwnerId(resumeId: string) {
  if (!isCloudResumeId(resumeId)) throw new ResumeNotFoundError()

  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登陆')

  return user.id
}

export async function subscribeToResumeConfigUpdates(
  callback: (
    payload: RealtimePostgresChangesPayload<{ [key: string]: any }>,
  ) => void,
) {
  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登陆')

  const channel = supabase
    .channel(`resume_config_changes:${user.id}:${crypto.randomUUID()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'resume_config',
        filter: `user_id=eq.${user.id}`,
      },
      (payload) => {
        callback(payload)
      },
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}
