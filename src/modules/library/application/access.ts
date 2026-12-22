import type {
  PersistedResumeSnapshot,
  ResumeListItem,
  ResumeType,
  VariantMetadata,
} from '@/modules/resume/contracts/snapshot'
import { ResumeNotFoundError } from '@/modules/resume/domain/identity'

export type ResumeStorage = 'local' | 'cloud'

export interface AccessibleResumeListItem extends ResumeListItem {
  isOffline: boolean
  storage: ResumeStorage
}

export interface AccessibleResumeRecord extends Record<string, unknown> {
  resume_id: string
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
  getOfflineResumeProjection: (
    id: string,
    fields: readonly string[],
  ) => Promise<Record<string, unknown>>
  getResumeById: (
    id: string,
    selector?: string,
  ) => Promise<Record<string, unknown>>
}

export function createLibraryQueries({
  getCurrentUser,
  getResumeSummaries,
  getOfflineResumeById,
  getOfflineResumeSummaries,
  getOfflineResumeProjection,
  getResumeById,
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

    const cloudResume = await getResumeById(resumeId)

    return {
      ...cloudResume,
      isOffline: false,
      storage: 'cloud',
    } as AccessibleResumeRecord
  }

  async function getAccessibleResumeMetadata(
    resumeId: string,
  ): Promise<AccessibleResumeRecord> {
    const selector = 'resume_id,display_name,description,type'
    const local = isOfflineResumeId(resumeId)

    const record = local
      ? await getOfflineResumeProjection(resumeId, [
          'resume_id',
          'display_name',
          'description',
          'type',
        ])
      : await getResumeById(resumeId, selector)

    return {
      ...record,
      isOffline: local,
      storage: local ? 'local' : 'cloud',
    } as AccessibleResumeRecord
  }

  async function getAccessibleResumeDerivedMetadata(
    resumeId: string,
  ): Promise<VariantMetadata | null> {
    const record = isOfflineResumeId(resumeId)
      ? await getOfflineResumeProjection(resumeId, ['derived_metadata'])
      : await getResumeById(resumeId, 'derived_metadata')

    return (record.derived_metadata as VariantMetadata | null) ?? null
  }

  async function getAccessibleResumeSection(
    resumeId: string,
    sectionKey: (typeof import('@/modules/resume/contracts/fields').FORM_DATA_KEYS)[number],
  ): Promise<Record<string, unknown>> {
    if (isOfflineResumeId(resumeId)) {
      return getOfflineResumeProjection(resumeId, [sectionKey])
    }

    return getResumeById(resumeId, sectionKey)
  }

  return {
    listAccessibleResumes,
    getAccessibleResumeById,
    getAccessibleResumeMetadata,
    getAccessibleResumeDerivedMetadata,
    getAccessibleResumeSection,
  }
}
