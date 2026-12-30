import type { ShareSettingsWrite } from '../contracts/management'
import type { ResumeShareRecord } from '../contracts/share.types'
import { decideLinkChange, type LinkCommand } from '../domain/link'

export interface OwnerActions {
  setResumeShareActive(
    id: string,
    active: boolean,
    revision: number,
  ): Promise<
    Pick<
      ResumeShareRecord,
      | 'settings_revision'
      | 'is_active'
      | 'has_password'
      | 'updated_at'
      | 'view_count'
      | 'last_viewed_at'
    >
  >
  updateResumeShareSettings(
    id: string,
    settings: ShareSettingsWrite,
    ownerId: string,
  ): Promise<
    Pick<
      ResumeShareRecord,
      | 'settings_revision'
      | 'is_active'
      | 'updated_at'
      | 'has_password'
      | 'label'
      | 'expires_at'
      | 'showEmail'
      | 'showPhone'
      | 'allowComments'
    >
  >
  archiveResumeShare(
    id: string,
    revision: number,
  ): Promise<
    Pick<
      ResumeShareRecord,
      'settings_revision' | 'is_active' | 'updated_at' | 'archivedAt'
    >
  >
  deleteResumeShare(id: string, revision: number): Promise<void>
}

export async function changeShareLink(
  ports: OwnerActions,
  record: ResumeShareRecord,
  command: LinkCommand,
) {
  const { id, settings_revision: revision } = record

  const plan = decideLinkChange(record, command)

  if (plan.kind === 'remove') {
    await ports.deleteResumeShare(id, revision)

    return null
  }

  if (plan.kind === 'settings' && !Object.keys(plan.changes).length)
    return record

  const patch =
    plan.kind === 'set-active'
      ? await ports.setResumeShareActive(id, plan.active, revision)
      : plan.kind === 'archive'
        ? await ports.archiveResumeShare(id, revision)
        : await ports.updateResumeShareSettings(
            id,
            { expectedRevision: revision, changes: plan.changes },
            record.user_id,
          )

  return { ...record, ...patch }
}
