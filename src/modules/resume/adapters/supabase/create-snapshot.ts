import { resumeChanges } from '@/modules/resume/application/changes'
import type { PreparedResumeCreation } from '@/modules/resume/contracts/prepared-creation'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { renderFields } from './render-record'
import supabase from '@/lib/transport/supabase/client'
import { accountIdentity } from '@/modules/identity/store/account'

const CREATED_RESUME_SELECTOR =
  'resume_id,display_name,description,created_at,updated_at'

interface CreatedResumeRecord extends Record<string, unknown> {
  resume_id: string
  display_name: string | null
  description: string | null
  created_at: string
  updated_at: string | null
}

type CreationTarget = Pick<
  PreparedResumeCreation,
  'ownerId' | 'resumeId' | 'operationId' | 'mode'
>

export async function findPreparedCloudResume(prepared: CreationTarget) {
  const owner = creationOwner(prepared)

  const { data, error } = await supabase
    .from('resume_config')
    .select(CREATED_RESUME_SELECTOR)
    .eq('user_id', owner)
    .eq('resume_id', prepared.resumeId)
    .maybeSingle()

  if (error) throw error

  return data
}

export async function createResumeFromSnapshot(
  prepared: PreparedResumeCreation,
) {
  const owner = creationOwner(prepared)
  const fields = renderFields(prepared.snapshot)

  const { data, error } = await supabase
    .from('resume_config')
    .insert({
      ...fields,
      type: 'default',
      resume_id: prepared.resumeId,
      user_id: owner,
      display_name: prepared.displayName,
      description: prepared.description,
    })
    .select(CREATED_RESUME_SELECTOR)
    .single()
    .overrideTypes<CreatedResumeRecord, { merge: false }>()

  if (error) throw error

  resumeChanges.publish(owner, 'created')
  notifyResumeReadChanged(prepared.resumeId)

  return data
}

function creationOwner(prepared: CreationTarget) {
  const { userId } = accountIdentity.getState()

  if (!userId || userId !== prepared.ownerId)
    throw new Error('登录状态已改变，请使用发起创建时的账号重试')
  if (
    prepared.mode !== 'cloud' ||
    prepared.resumeId !== prepared.operationId ||
    !isCloudResumeId(prepared.resumeId)
  )
    throw new Error('云端创建操作无效')

  return userId
}
