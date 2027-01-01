import type { PreparedResumeCreation } from '@/modules/resume/contracts/prepared-creation'
import { accountIdentity } from '@/modules/identity/store/account'
import { renderFields } from './render-record'
import { insertResume } from './form'

interface CreatedResumeRecord {
  resume_id: string
  display_name: string | null
  description: string | null
  created_at: string
  updated_at: string | null
}

export async function createResumeFromSnapshot(
  prepared: PreparedResumeCreation,
) {
  const { userId } = accountIdentity.getState()

  if (!userId || userId !== prepared.ownerId)
    throw new Error('登录状态已改变，请使用发起创建时的账号重试')
  if (prepared.mode !== 'cloud' || prepared.resumeId !== prepared.operationId)
    throw new Error('云端创建操作无效')

  return insertResume<CreatedResumeRecord>(
    userId,
    {
      ...renderFields(prepared.snapshot),
      type: 'default',
      display_name: prepared.displayName,
      description: prepared.description,
    },
    prepared.resumeId,
    'resume_id,display_name,description,created_at,updated_at',
  )
}
