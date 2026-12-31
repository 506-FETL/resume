import { accountIdentity } from '@/modules/identity/store/account'
import type { ResumeListItem } from '@/modules/resume/contracts/catalog'
import {
  isOfflineResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import type { VariantMetadata } from '@/modules/resume/contracts/schema/variant/types'
import type { ResumeLabels } from '@/modules/resume/domain/metadata'
import type { ResumeSection } from '@/modules/resume/domain/section'
import { getOfflineResumeSummaries } from '@/modules/resume/adapters/indexeddb/summaries'
import {
  readOfflineResumeMetadata,
  readOfflineVariantMetadata,
  readOfflineResumeSection,
} from '@/modules/resume/adapters/indexeddb/queries'
import { getOfflineResumeById } from '@/modules/resume/library/adapters/local-documents'
import { getResumeSummaries } from '@/modules/resume/adapters/supabase/catalog/summaries'
import {
  readCloudResume,
  readCloudResumeMetadata,
  readCloudVariantMetadata,
  readCloudResumeSection,
} from '@/modules/resume/adapters/supabase/get-by-id'

export type ResumeStorage = 'local' | 'cloud'

export interface AccessibleResumeListItem extends ResumeListItem {
  isOffline: boolean
  storage: ResumeStorage
}

export interface AccessibleResumeRecord extends Record<string, unknown> {
  resume_id: string
  created_at?: string
  updated_at?: string | null
  display_name?: string
  description?: string
  type: ResumeListItem['type']
  isOffline: boolean
  storage: ResumeStorage
}

export async function listAccessibleResumes(
  limit?: number,
): Promise<AccessibleResumeListItem[]> {
  const [local, cloud] = await Promise.all([
    getOfflineResumeSummaries(limit),
    accountIdentity.getState().userId ? getResumeSummaries(limit) : [],
  ])

  const rows = [
    ...cloud.map((row) => ({
      ...row,
      isOffline: false,
      storage: 'cloud' as const,
    })),
    ...local.map((row) => ({
      ...row,
      isOffline: true,
      storage: 'local' as const,
    })),
  ]

  return limit === undefined ? rows : rows.slice(0, limit)
}

export async function getAccessibleResumeById(
  id: string,
): Promise<AccessibleResumeRecord> {
  if (isOfflineResumeId(id)) {
    const resume = await getOfflineResumeById(id)

    if (!resume) throw new ResumeNotFoundError()

    const { data, ...metadata } = resume

    return { ...data, ...metadata, isOffline: true, storage: 'local' }
  }

  const resume = await readCloudResume(id)

  return {
    ...resume,
    isOffline: false,
    storage: 'cloud',
  } as AccessibleResumeRecord
}

export async function getAccessibleResumeMetadata(id: string) {
  const local = isOfflineResumeId(id)

  const record = local
    ? await readOfflineResumeMetadata(id)
    : await readCloudResumeMetadata(id)

  return {
    ...record,
    isOffline: local,
    storage: local ? 'local' : 'cloud',
  } as AccessibleResumeRecord
}

export async function getAccessibleResumeDerivedMetadata(id: string) {
  const record = isOfflineResumeId(id)
    ? await readOfflineVariantMetadata(id)
    : await readCloudVariantMetadata(id)

  return (record.derived_metadata as VariantMetadata | null) ?? null
}

export function getAccessibleResumeSection(id: string, section: ResumeSection) {
  return isOfflineResumeId(id)
    ? readOfflineResumeSection(id, section)
    : readCloudResumeSection(id, section)
}

export async function updateAccessibleResumeMeta(
  id: string,
  patch: Pick<ResumeListItem, 'display_name' | 'description'>,
  original: ResumeLabels,
) {
  if (isOfflineResumeId(id)) {
    const { updateOfflineResumeMeta } =
      await import('@/modules/resume/adapters/indexeddb/mutations')

    await updateOfflineResumeMeta(id, patch, original)

    return
  }

  const { updateResumeLibraryMeta } =
    await import('@/modules/resume/adapters/supabase/library-events')

  await updateResumeLibraryMeta(id, patch, original)
}
