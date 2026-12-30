import { notifyResumeReadChanged } from '../../application/read-events'
import type { NewVariant } from '../../contracts/variant-draft'
import { applyOfflineChanges } from './storage/legacy-fields'
import { getDB } from './storage/database'
import { generateResumeId } from './mutations'

export async function saveOfflineVariant(
  { snapshot, ...fields }: NewVariant,
  assertCurrent: () => void,
) {
  const db = await getDB()
  const tx = db.transaction('resumes', 'readwrite')
  const parent = await tx.store.get(fields.parent_resume_id)

  if (!parent) throw new Error('源简历不存在')

  const draftId = generateResumeId()
  const revision = new Date().toISOString()

  assertCurrent()

  await Promise.all([
    tx.done,
    tx.store.add({
      ...fields,
      resume_id: draftId,
      type: parent.type,
      data: applyOfflineChanges(parent.data, snapshot),
      created_at: revision,
      updated_at: revision,
    }),
  ])

  notifyResumeReadChanged(draftId)

  return { draftId, revision }
}
