import {
  getOfflineResumeById,
  getOfflineResumeProjection,
} from '@/modules/resume/adapters/indexeddb/queries'
import { getOrderedOfflineResumeIds } from '@/modules/library/adapters/indexeddb/library-index'
import {
  isCloudResumeId,
  isOfflineResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/domain/identity'
import {
  readLatestResumePreview,
  readResumePreview,
} from '@/modules/resume/adapters/supabase/preview-options'
import { readOwnedResumeRow } from '@/modules/resume/adapters/supabase/read-owned-row'
import { ensureCloudResumeTemplateBinding } from '@/modules/template/adapters/supabase/template-binding'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'

export interface CanvasResume {
  id: string
  name: string
  updatedAt?: string
  snapshot: ReturnType<typeof buildResumeSnapshot>
}

const snapshots = new Map<string, CanvasResume>()
const pending = new Map<string | null, Promise<CanvasResume | null>>()

export function invalidateCanvasResumes(id?: string) {
  if (id) {
    snapshots.delete(id)
    pending.delete(id)
    pending.delete(null)
  } else {
    snapshots.clear()
    pending.clear()
  }
}

export function loadCanvasResume(owner: string, id: string | null) {
  const current = pending.get(id)

  if (current) return current

  const request = readResume(owner, id)
    .then((resume) => {
      if (resume && pending.get(id) === request) {
        snapshots.set(resume.id, resume)

        if (snapshots.size > 12)
          snapshots.delete(snapshots.keys().next().value!)
      }

      return resume
    })
    .finally(() => {
      if (pending.get(id) === request) pending.delete(id)
    })

  pending.set(id, request)

  return request
}

async function readResume(
  owner: string,
  id: string | null,
): Promise<CanvasResume | null> {
  if (!id) {
    const data = await readLatestResumePreview(owner)

    if (data) return cloudPreview(owner, data)

    const [localId] = await getOrderedOfflineResumeIds(1)

    return localId ? localPreview(localId) : null
  }

  if (!isOfflineResumeId(id) && !isCloudResumeId(id))
    throw new ResumeNotFoundError()

  const cached = snapshots.get(id)

  if (cached?.updatedAt) {
    const meta = isOfflineResumeId(id)
      ? await getOfflineResumeProjection(id, ['updated_at'])
      : await readOwnedResumeRow(id, owner, 'updated_at')

    if (meta.updated_at === cached.updatedAt) return cached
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
