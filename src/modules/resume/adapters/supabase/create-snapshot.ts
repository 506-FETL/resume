import { resumeChanges } from '@/modules/resume/application/changes'
import type { PreparedResumeCreation } from '@/modules/resume/contracts/prepared-creation'
import { CreationWriteRejected } from '@/modules/resume/creation/contracts/creation'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { renderFields, readRenderedSnapshot } from './render-record'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { RESUME_PERSISTED_SELECTOR } from '@/modules/resume/contracts/persisted-fields'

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
  const user = await assertCreationOwner(prepared)

  const { data, error } = await supabase
    .from('resume_config')
    .select(`${CREATED_RESUME_SELECTOR},template_binding`)
    .eq('user_id', user.id)
    .eq('resume_id', prepared.resumeId)
    .maybeSingle()

  if (error) throw error

  return data
}

export async function createResumeFromSnapshot(
  prepared: PreparedResumeCreation,
) {
  const user = await assertCreationOwner(prepared).catch((cause) => {
    // 此时还没发出 INSERT，允许修复登录状态后重新提交。
    throw new CreationWriteRejected(
      cause instanceof Error ? cause.message : '无法确认登录状态，请重试',
      cause,
    )
  })

  const fields = renderFields(prepared.snapshot)

  const { data, error } = await supabase
    .from('resume_config')
    .insert({
      ...fields,
      type: 'default',
      resume_id: prepared.resumeId,
      user_id: user.id,
      display_name: prepared.displayName,
      description: prepared.description,
    })
    .select(`${CREATED_RESUME_SELECTOR},${RESUME_PERSISTED_SELECTOR}`)
    .single()
    .overrideTypes<CreatedResumeRecord, { merge: false }>()

  if (error) throw error

  if (data?.resume_id !== prepared.resumeId)
    throw new Error('未收到目标简历的创建回执')

  resumeChanges.publish(user.id, 'created')
  notifyResumeReadChanged(prepared.resumeId)

  return { ...data, snapshot: readRenderedSnapshot(data) }
}

async function assertCreationOwner(prepared: CreationTarget) {
  const user = await readSessionOwner()

  if (!user || user.id !== prepared.ownerId)
    throw new Error('登录状态已改变，请使用发起创建时的账号重试')
  if (
    prepared.mode !== 'cloud' ||
    prepared.resumeId !== prepared.operationId ||
    !isCloudResumeId(prepared.resumeId)
  )
    throw new Error('云端创建操作无效')

  return user
}
