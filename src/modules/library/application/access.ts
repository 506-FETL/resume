import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { ResumeListItem } from '@/modules/resume/contracts/catalog'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { VariantMetadata } from '@/modules/resume/contracts/schema/variant/types'
import { ResumeNotFoundError } from '@/modules/resume/contracts/identity'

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
  type: ResumeType
  isOffline: boolean
  storage: ResumeStorage
}

export interface ResumeMetaPatch {
  display_name?: string
  description?: string
}

type SectionKey =
  (typeof import('@/modules/resume/contracts/fields').FORM_DATA_KEYS)[number]

interface DetailReader {
  metadata(id: string): Promise<Record<string, unknown>>
  variant(id: string): Promise<Record<string, unknown>>
  section(id: string, key: SectionKey): Promise<Record<string, unknown>>
}

interface ReadPorts {
  isOfflineResumeId: (id: string) => boolean
  getOfflineResumeSummaries: (limit?: number) => Promise<ResumeListItem[]>
  getResumeSummaries: (limit?: number) => Promise<ResumeListItem[]>
  getCurrentUser: () => Promise<unknown>
  getOfflineResumeById: (
    id: string,
  ) => Promise<
    (ResumeListItem & { data: Partial<PersistedResumeSnapshot> }) | undefined
  >
  readCloudResume(id: string): Promise<Record<string, unknown>>
  offline: DetailReader
  cloud: DetailReader
}

export function createLibraryQueries({
  getCurrentUser,
  getResumeSummaries,
  getOfflineResumeById,
  getOfflineResumeSummaries,
  offline,
  cloud,
  readCloudResume,
  isOfflineResumeId,
}: ReadPorts) {
  async function listAccessibleResumes(
    limit?: number,
  ): Promise<AccessibleResumeListItem[]> {
    const localPromise = getOfflineResumeSummaries(limit)

    const cloudPromise = getCurrentUser().then((user) =>
      user ? getResumeSummaries(limit) : [],
    )

    const [cloudResumes, localResumes] = await Promise.all([
      cloudPromise,
      localPromise,
    ])

    const rows = [
      ...cloudResumes.map((resume) => ({
        ...resume,
        isOffline: false,
        storage: 'cloud' as const,
      })),
      ...localResumes.map((resume) => ({
        ...resume,
        isOffline: true,
        storage: 'local' as const,
      })),
    ]

    return limit === undefined ? rows : rows.slice(0, limit)
  }

  async function getAccessibleResumeById(
    resumeId: string,
  ): Promise<AccessibleResumeRecord> {
    if (isOfflineResumeId(resumeId)) {
      const localResume = await getOfflineResumeById(resumeId)

      if (!localResume) throw new ResumeNotFoundError()

      const { data, ...metadata } = localResume

      return {
        ...(data as Partial<PersistedResumeSnapshot>),
        ...metadata,
        isOffline: true,
        storage: 'local',
      }
    }

    const cloudResume = await readCloudResume(resumeId)

    return {
      ...cloudResume,
      isOffline: false,
      storage: 'cloud',
    } as AccessibleResumeRecord
  }

  async function getAccessibleResumeMetadata(
    resumeId: string,
  ): Promise<AccessibleResumeRecord> {
    const local = isOfflineResumeId(resumeId)
    const record = await (local ? offline : cloud).metadata(resumeId)

    return {
      ...record,
      isOffline: local,
      storage: local ? 'local' : 'cloud',
    } as AccessibleResumeRecord
  }

  async function getAccessibleResumeDerivedMetadata(
    resumeId: string,
  ): Promise<VariantMetadata | null> {
    const reader = isOfflineResumeId(resumeId) ? offline : cloud
    const record = await reader.variant(resumeId)

    return (record.derived_metadata as VariantMetadata | null) ?? null
  }

  async function getAccessibleResumeSection(
    resumeId: string,
    sectionKey: SectionKey,
  ): Promise<Record<string, unknown>> {
    const reader = isOfflineResumeId(resumeId) ? offline : cloud

    return reader.section(resumeId, sectionKey)
  }

  return {
    listAccessibleResumes,
    getAccessibleResumeById,
    getAccessibleResumeMetadata,
    getAccessibleResumeDerivedMetadata,
    getAccessibleResumeSection,
  }
}
