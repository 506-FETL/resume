import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'

const date = '2026-10-01T00:00:00Z'

export const fixed = {
  kind: 'history',
  versionId: 12,
  versionNo: 4,
  versionLabel: '投递版',
  versionCreatedAt: date,
} as const

export const version = {
  id: 12,
  version_no: 4,
  version_name: null,
  milestone_name: '投递版',
  created_at: date,
}

export const share: ResumeShareRecord = {
  id: 'link',
  settings_revision: 1,
  resume_id: 'resume',
  user_id: 'owner',
  display_name: '开发简历',
  label: '评审',
  token: 'test-long-local-share-token',
  created_at: date,
  updated_at: date,
  is_active: true,
  has_password: false,
  expires_at: null,
  currentReleaseId: 'release',
  purpose: 'review',
  allowComments: true,
  showEmail: true,
  showPhone: false,
  last_viewed_at: date,
  view_count: 2,
  currentRelease: {
    id: 'release',
    displayName: '开发简历',
    releaseNo: 2,
    source: fixed,
    createdAt: date,
  },
  versionId: 12,
  source: fixed,
  documentRevision: 1,
  archivedAt: null,
}
