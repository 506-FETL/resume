import supabase from '@/lib/transport/supabase/client'
import { resumeChanges } from '../../application/changes'
import { notifyResumeReadChanged } from '../../application/read-events'
import type { NewVariant } from '../../contracts/variant-draft'
import { mayHaveCommitted } from './write-result'
import { renderFields } from './render-record'

export async function saveCloudVariant(
  { snapshot, ...fields }: NewVariant,
  owner: string | null,
  assertCurrent: () => void,
) {
  if (!owner) throw new Error('请先登录')

  const draftId = crypto.randomUUID()

  assertCurrent()

  const { data, error, status } = await supabase
    .from('resume_config')
    .insert({
      ...fields,
      ...renderFields(snapshot),
      resume_id: draftId,
      user_id: owner,
    })
    .select('updated_at')
    .single()

  // 插入响应丢失时，只按本次生成的编号确认一次。
  let revision = data?.updated_at

  if (error) {
    if (!mayHaveCommitted(status)) throw error

    const saved = await supabase
      .from('resume_config')
      .select('updated_at')
      .eq('resume_id', draftId)
      .eq('user_id', owner)
      .maybeSingle()

    if (!saved.data) throw error

    revision = saved.data.updated_at
  }
  if (!revision) throw new Error('无法确认副本是否保存，请在简历库核对。')

  resumeChanges.publish(owner, 'created')
  notifyResumeReadChanged(draftId)

  return { draftId, revision }
}
