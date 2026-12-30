import type { ResumeListItem } from '../../contracts/catalog'
import { libraryEdits, type ResumeLabels } from '../../domain/metadata'
import { resumeChanges } from '@/modules/resume/application/changes'
import type {
  RealtimePostgresChangesPayload,
  REALTIME_SUBSCRIBE_STATES,
} from '@supabase/supabase-js'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'

export async function updateResumeLibraryMeta(
  resumeId: string,
  fields: ResumeLabels,
  original: ResumeLabels,
) {
  const userId = await getResumeOwnerId(resumeId)
  const changes = libraryEdits(original, fields)

  if (!Object.keys(changes).length) return null

  let update = supabase
    .from('resume_config')
    .update(changes)
    .eq('user_id', userId)
    .eq('resume_id', resumeId)

  for (const key of Object.keys(changes) as (keyof ResumeLabels)[]) {
    const before = original[key]

    update = before == null ? update.is(key, null) : update.eq(key, before)
  }

  const { data, error } = await update
    .select('display_name,description,updated_at')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('简历信息已变化，请保留输入，刷新后重新核对。')
  if (!data.updated_at) throw new Error('未能确认简历信息已保存，请刷新核对。')

  if ('display_name' in changes) resumeChanges.publish(userId, 'renamed')

  notifyResumeReadChanged(resumeId)

  return data
}

async function getResumeOwnerId(resumeId: string) {
  if (!isCloudResumeId(resumeId)) throw new ResumeNotFoundError()

  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  return user.id
}

type ResumeConfigRow = Pick<
  ResumeListItem,
  | 'resume_id'
  | 'created_at'
  | 'updated_at'
  | 'type'
  | 'display_name'
  | 'description'
> & { template_binding: unknown }

export async function subscribeToResumeConfigUpdates(
  callback: (payload: RealtimePostgresChangesPayload<ResumeConfigRow>) => void,
  onStatus?: (status: REALTIME_SUBSCRIBE_STATES) => void,
  expectedOwner?: string | null,
) {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  if (expectedOwner && expectedOwner !== user.id)
    throw new Error('订阅账号已变化')

  const channel = supabase
    .channel(`resume_config_changes:${user.id}:${crypto.randomUUID()}`)
    .on<ResumeConfigRow>(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'resume_config',
        filter: `user_id=eq.${user.id}`,
      },
      callback,
    )
    .subscribe(onStatus)

  return () => {
    supabase.removeChannel(channel)
  }
}
