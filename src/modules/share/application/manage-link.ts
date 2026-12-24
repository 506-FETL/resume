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
  ): Promise<number>
  archiveResumeShare(id: string, revision: number): Promise<void>
  deleteResumeShare(id: string, revision: number): Promise<void>
  getResumeShareRecord(id: string): Promise<ResumeShareRecord>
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

  let saved: ResumeShareRecord

  if (plan.kind === 'set-active') {
    const result = await ports.setResumeShareActive(id, plan.active, revision)

    assertCurrent()
    saved = { ...record, ...result }
  } else {
    let savedRevision: number | undefined

    if (plan.kind === 'archive') await ports.archiveResumeShare(id, revision)
    else {
      if (!Object.keys(plan.changes).length) return record

      savedRevision = await ports.updateResumeShareSettings(
        id,
        { expectedRevision: revision, changes: plan.changes },
        assertCurrent,
      )
    }

    assertCurrent()

    // 归档时间由数据库生成。设置请求的成功也不能证明回读时密码和可见性仍与请求一致。
    try {
      saved = await ports.getResumeShareRecord(id)
    } catch (cause) {
      assertCurrent()

      throw new ShareChangeUnconfirmed(cause)
    }

    assertCurrent(saved.user_id)

    if (
      savedRevision !== undefined &&
      saved.settings_revision !== savedRevision
    )
      throw new ShareChangeUnconfirmed()
  }

  if (!confirmsLinkChange(record, saved, plan))
    throw new ShareChangeUnconfirmed()

  return saved
}
