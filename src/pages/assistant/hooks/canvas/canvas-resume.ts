import { getOfflineResumeById } from '@/modules/resume/library/adapters/local-documents'
import { readOfflineResumeRevision } from '@/modules/resume/adapters/indexeddb/queries'
import { getOrderedOfflineResumeIds } from '@/modules/resume/adapters/indexeddb/library-index'
import {
  isCloudResumeId,
  isOfflineResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import {
  readLatestResumePreview,
  readResumePreview,
} from '@/modules/resume/adapters/supabase/preview-options'
import { readOwnedResumeRevision } from '@/modules/resume/adapters/supabase/owned-metadata'
import { ensureCloudResumeTemplateBinding } from '@/modules/resume/library/adapters/cloud-documents'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'

export interface CanvasResume {
  id: string
  name: string
  updatedAt?: string
  snapshot: ReturnType<typeof buildResumeSnapshot>
}

export async function readCanvasResume(
  owner: string,
  id: string | null,
  cached?: CanvasResume | null,
): Promise<CanvasResume | null> {
  if (!id) {
    const data = await readLatestResumePreview(owner)

    if (data) return cloudPreview(owner, data)

    const [localId] = await getOrderedOfflineResumeIds(1)

    return localId ? localPreview(localId) : null
  }

  if (!isOfflineResumeId(id) && !isCloudResumeId(id))
    throw new ResumeNotFoundError()

  if (cached?.id === id && cached.updatedAt) {
    const revision = isOfflineResumeId(id)
      ? await readOfflineResumeRevision(id)
      : await readOwnedResumeRevision(id, owner)

    if (revision === cached.updatedAt) return cached
  }

  return isOfflineResumeId(id)
    ? localPreview(id)
    : cloudPreview(owner, await readResumePreview(id, owner))
}

async function cloudPreview(owner: string, record: Record<string, unknown>) {
  const id = record.resume_id as string

  const binding = await ensureCloudResumeTemplateBinding(
    id,
    owner,
    record.template_binding,
  )

  return {
    id,
    name: (record.display_name as string | null) ?? '未命名',
    updatedAt: record.updated_at as string | undefined,
    snapshot: buildResumeSnapshot({ ...record, template_binding: binding }),
  }
}

async function localPreview(id: string) {
  const record = await getOfflineResumeById(id)

  if (!record) throw new ResumeNotFoundError()

  return {
    id,
    name: record.display_name ?? '未命名',
    updatedAt: record.updated_at,
    snapshot: buildResumeSnapshot({ ...record.data, type: record.type }),
  }
}
