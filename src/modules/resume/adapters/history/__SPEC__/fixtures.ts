import type {
  ResumeHistoryVersionMeta,
  HistoryVersionDeletion,
} from '../../../contracts/history'

export function versionRow(resumeId: string): ResumeHistoryVersionMeta {
  return {
    id: 7,
    version_no: 3,
    version_name: null,
    user_id: 'owner',
    resume_id: resumeId,
    status: 'frozen',
    created_at: '2026-12-11T10:20:00Z',
    updated_at: '2026-12-11T10:20:00Z',
    projection_reference_date: '2026-12-11',
    document_revision: 1,
    source_type: 'manual',
    tags: [],
    company_id: null,
    submitted_at: null,
    base_updated_at: null,
    content_hash: null,
    description: null,
    milestone_name: null,
  }
}

export function deletionTarget(resumeId: string): HistoryVersionDeletion {
  const row = versionRow(resumeId)

  return {
    ownerId: row.user_id,
    resumeId,
    resumeName: null,
    versionId: row.id,
    versionNo: row.version_no,
    name: null,
    revision: row.updated_at,
    events: [],
  }
}
