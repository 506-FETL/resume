import {
  preparationDatabase,
  preparationScope,
} from '@/lib/data/preparation-database'
import type { OfflineResumeRecord } from '@/modules/resume/contracts/offline-record'
import {
  isOfflineResumeId,
  isResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import { readProjection } from '@/modules/resume/adapters/supabase/get-by-id'
import { RENDER_FIELDS } from '@/modules/resume/contracts/persisted-fields'
import isEqual from 'es-toolkit/compat/isEqual'
import { derivedEvidence } from './evidence-service'
import { loadPreparation, updatePreparation } from './preparation/storage'

export async function prepareTransferTarget(
  resume: OfflineResumeRecord,
  owner: string,
) {
  const db = await preparationDatabase()
  const key = (id: string) => 'migration:' + preparationScope(owner) + ':' + id
  const { resume_id: id, parent_resume_id: parent } = resume
  const revision = resume.updated_at || resume.created_at

  async function mapping(id: string) {
    const stored = await db.get('drafts', key(id))

    return typeof stored === 'string' ? { targetId: stored } : stored
  }

  const previous = await mapping(id)

  let targetId: string | undefined =
    previous?.revision === revision ? previous?.targetId : undefined

  // 旧版只存目标 ID。首次重试核对并回填 revision 后，不再查询云端原稿。
  if (previous?.targetId && !previous.revision) {
    const { templateBinding, ...content } = resume.data

    const fields: Record<string, unknown> = {
      ...content,
      ...(templateBinding && { template_binding: templateBinding }),
      display_name: resume.display_name,
      description: resume.description,
      linked_jd_text: resume.linked_jd_text,
    }

    const columns = [
      ...RENDER_FIELDS.filter((field) => field in fields),
      'display_name',
      'description',
      'linked_jd_text',
    ]

    const cloud = await readProjection(
      previous.targetId,
      columns.join(','),
    ).catch((error) => {
      if (!isResumeNotFoundError(error)) throw error

      return null
    })

    if (
      !cloud ||
      columns.every((key) => isEqual(fields[key] ?? null, cloud[key] ?? null))
    )
      targetId = previous.targetId
  }

  targetId ??= crypto.randomUUID()

  if (previous?.revision !== revision || targetId !== previous?.targetId)
    await db.put('drafts', { targetId, revision }, key(id))

  const parentTargetId =
    parent && isOfflineResumeId(parent)
      ? (await mapping(parent))?.targetId
      : (parent ?? undefined)

  return {
    targetId,
    parentTargetId,
    async copyPreparation() {
      const [guest, owned] = await Promise.all([
        loadPreparation(id, null),
        loadPreparation(id, owner),
      ])

      const inherited = derivedEvidence(resume.derived_metadata, resume.data)

      await updatePreparation(targetId, owner, (existing) => ({
        ...guest,
        ...owned,
        ...existing,
        evidence: [
          ...new Map(
            [
              ...guest.evidence,
              ...inherited,
              ...owned.evidence,
              ...existing.evidence,
            ].map((item) => [item.id, item]),
          ).values(),
        ],
        resolutions: {
          ...guest.resolutions,
          ...owned.resolutions,
          ...existing.resolutions,
        },
      }))
    },
  }
}
