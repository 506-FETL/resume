import type { ShareSettingsWrite } from '../contracts/management'
import {
  ShareChangeUnconfirmed,
  type PublicationScope,
} from '../contracts/publication'
import type { ResumeShareRecord } from '../contracts/share.types'
import {
  decideLinkChange,
  confirmsLinkChange,
  type LinkCommand,
} from '../domain/link'
import type { createCreationJournal } from './creation-recovery'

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
    assertCurrent: PublicationScope['assertCurrent'],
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
  scope: PublicationScope,
  journal: ReturnType<typeof createCreationJournal>,
  record: ResumeShareRecord,
  command: LinkCommand,
) {
  const { id, token, settings_revision: revision } = record
  const { assertCurrent } = scope

  assertCurrent(record.user_id)

  const plan = decideLinkChange(record, command)

  if (plan.kind === 'remove') {
    await ports.deleteResumeShare(id, revision)
    assertCurrent()
    journal.removed(token)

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
            assertCurrent,
          )

  assertCurrent()

  const saved = { ...record, ...patch }

  if (!confirmsLinkChange(record, saved, plan))
    throw new ShareChangeUnconfirmed()

  return saved
}
