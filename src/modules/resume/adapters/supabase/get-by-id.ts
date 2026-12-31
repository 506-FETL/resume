import type { ResumeAppearancePatch } from '../../contracts/schema/config/appearance'
import type { ResumeType } from '../../contracts/schema/resume-type'
import { checkedResumeSection, type ResumeSection } from '../../domain/section'
import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import { readOwnedResumeRow } from './read-owned-row'
import { accountIdentity } from '@/modules/identity/store/account'

export async function readProjection<T = Record<string, unknown>>(
  id: string,
  selector: string,
) {
  if (!isCloudResumeId(id)) throw new ResumeNotFoundError()

  const { userId } = accountIdentity.getState()

  if (!userId) throw new Error('用户未登陆')

  return (await readOwnedResumeRow(id, userId, selector)) as T
}

export function readCloudResume(id: string) {
  return readProjection(id, '*')
}

export function readCloudResumeType(id: string) {
  return readProjection<{ type: ResumeType }>(id, 'type')
}

export function readCloudResumeRevision(id: string) {
  return readProjection<{ updated_at: string | null }>(id, 'updated_at')
}

export function readCloudResumeAppearance(id: string) {
  return readProjection<
    ResumeAppearancePatch & {
      parent_resume_id: string | null
      display_name: string | null
      updated_at: string | null
    }
  >(id, 'spacing,font,theme,display_name,updated_at,parent_resume_id')
}

export function readCloudResumeJobDescription(id: string) {
  return readProjection<{
    linked_jd_text: string | null
    updated_at: string | null
  }>(id, 'linked_jd_text,updated_at')
}

export function readCloudResumeMetadata(id: string) {
  return readProjection(
    id,
    'resume_id,display_name,description,type,created_at,updated_at',
  )
}

export function readCloudVariantMetadata(id: string) {
  return readProjection(id, 'derived_metadata')
}

export async function readCloudResumeSection(
  id: string,
  section: ResumeSection,
) {
  return readProjection(id, checkedResumeSection(section))
}
