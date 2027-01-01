import supabase from '@/lib/transport/supabase/client'
import {
  hasLegacyPasswordIntent,
  clearLegacyPasswordIntent,
} from './pending-activation'
import {
  SharePasswordRequired,
  ShareChangeUnconfirmed,
  ShareSettingsConflict,
} from '../../contracts/publication'
import type { ResumeShareRecord } from '../../contracts/share.types'
import type { ShareSettingsWrite } from '../../contracts/management'
import { getDatabaseFunctionUrl } from '@/lib/transport/supabase/edge-functions'
import { hasShareSettings } from './records'

async function changeState(
  id: string,
  expectedRevision: number,
  action: 'enable' | 'disable' | 'archive' | 'delete',
) {
  const { data, error, status } = await supabase.rpc('change_share_state', {
    p_share_id: id,
    p_expected_revision: expectedRevision,
    p_action: action,
  })

  if (error?.code === 'PS409') throw new ShareSettingsConflict()
  if (error && (!status || status === 408 || status >= 500))
    throw new ShareChangeUnconfirmed(error)
  if (error) throw error

  return data
}

export async function setResumeShareActive(
  share: ResumeShareRecord,
  active: boolean,
) {
  const { id, settings_revision } = share

  // 更早的客户端只在本机记录待设密意图，数据库迁移无法识别这部分未完成链接。
  if (active && !share.has_password && hasLegacyPasswordIntent(id))
    throw new SharePasswordRequired()

  const saved = await changeState(
    id,
    settings_revision,
    active ? 'enable' : 'disable',
  )

  if (
    saved?.is_active !== active ||
    !Number.isSafeInteger(saved.settings_revision)
  )
    throw new ShareChangeUnconfirmed()
  if (saved.has_password) clearLegacyPasswordIntent(id)

  return saved
}

export async function updateResumeShareSettings(
  shareId: string,
  command: ShareSettingsWrite,
) {
  const {
    data: { session },
  } = await supabase.auth.getSession()

  const token = session?.access_token

  if (!session || !token) throw new Error('用户未登录')

  const response = await fetch(getDatabaseFunctionUrl('resume-share'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      op: 'update_settings',
      shareId,
      expectedRevision: command.expectedRevision,
      ...command.changes,
    }),
  }).catch((error: unknown) => {
    throw new ShareChangeUnconfirmed(error)
  })

  if (!response.ok) {
    const payload = await response.json().catch(() => null)

    if (
      (response.status === 409 &&
        payload?.error === 'share_settings_conflict') ||
      (response.status === 404 && payload?.error === 'not_found')
    )
      throw new ShareSettingsConflict()

    if (response.status >= 500 || response.status === 408)
      throw new ShareChangeUnconfirmed()

    throw new Error('更新分享设置失败，请稍后重试')
  }

  const result = await response.json().catch(() => null)
  const saved = result?.settings
  const { password, showPhone, showEmail, allowComments } = command.changes

  if (
    result?.ok !== true ||
    !Number.isSafeInteger(saved?.settings_revision) ||
    !hasShareSettings(saved) ||
    (password !== undefined && saved.has_password !== (password !== null)) ||
    (showPhone !== undefined && saved.show_phone !== showPhone) ||
    (showEmail !== undefined && saved.show_email !== showEmail) ||
    (allowComments !== undefined && saved.allow_comments !== allowComments)
  )
    throw new ShareChangeUnconfirmed()
  if (password === null || saved.has_password)
    clearLegacyPasswordIntent(shareId)

  const { show_email, show_phone, allow_comments, ...patch } = saved

  return {
    ...patch,
    showEmail: show_email,
    showPhone: show_phone,
    allowComments: allow_comments,
  }
}

export async function archiveResumeShare(id: string, revision: number) {
  const result = await changeState(id, revision, 'archive')

  if (!result?.archived_at) throw new ShareChangeUnconfirmed()

  const { archived_at, ...patch } = result

  return { ...patch, archivedAt: archived_at }
}

export async function deleteResumeShare(
  id: string,
  revision: number,
): Promise<void> {
  const saved = await changeState(id, revision, 'delete')

  if (saved?.id !== id) throw new ShareChangeUnconfirmed()

  clearLegacyPasswordIntent(id)
}
