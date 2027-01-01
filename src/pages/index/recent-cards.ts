import { isCloudResumeId } from '@/modules/resume/contracts/identity'
import { RESUME_TYPES } from '@/modules/resume/contracts/schema/resume-type'
import {
  readRecentCards,
  writeRecentCards,
} from '@/modules/resume/library/application/recent-cards'
import type { Resume } from './types'

// 云端列表与本地摘要之间只传递卡片用到的字段，不能直接序列化整份简历。
function summary({
  resume_id,
  display_name,
  type,
  created_at,
  updated_at,
  parent_resume_id,
}: Resume): Resume {
  return {
    resume_id,
    display_name: display_name ?? undefined,
    type,
    created_at,
    updated_at,
    parent_resume_id,
    isOffline: false,
  }
}

function readCard(value: unknown): Resume | undefined {
  if (!value || typeof value !== 'object') return

  const row = value as Partial<Resume>

  const {
    resume_id,
    display_name,
    type,
    created_at,
    updated_at,
    parent_resume_id,
  } = row

  if (
    !isCloudResumeId(resume_id) ||
    row.isOffline ||
    (parent_resume_id != null && !isCloudResumeId(parent_resume_id)) ||
    (display_name != null && typeof display_name !== 'string') ||
    !type ||
    !RESUME_TYPES.includes(type) ||
    typeof created_at !== 'string' ||
    !Number.isFinite(Date.parse(created_at)) ||
    typeof updated_at !== 'string' ||
    !Number.isFinite(Date.parse(updated_at))
  )
    return

  return summary(row as Resume)
}

export function readDashboardCards(owner: string) {
  const rows = readRecentCards(owner)

  if (!Array.isArray(rows) || rows.length > 2) return []

  const items = rows.map(readCard)

  return items.every((item) => item !== undefined) ? items : []
}

export function rememberDashboardCards(owner: string, items: Resume[]) {
  writeRecentCards(owner, items.slice(0, 2).map(summary))
}
