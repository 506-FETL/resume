import { z } from 'zod'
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
import type { ShareSettingsWrite } from '../../contracts/management'
import { getDatabaseFunctionUrl } from '@/lib/transport/supabase/edge-functions'

async function changeState(
  id: string,
  expectedRevision: number,
  action: 'enable' | 'disable' | 'archive' | 'delete',
) {
  const { data, error, status } = await supabase.rpc('change_share_state', {
    p_share_id: id,
    p_expected_revision: expectedRevision,
    p_action: action,
    p_operation_id: null,
    p_require_password: action === 'enable' && hasLegacyPasswordIntent(id),
  })

  if (error?.code === 'PS401') throw new SharePasswordRequired()
  if (error?.code === 'PS409') throw new ShareSettingsConflict()
  if (error && (!status || status === 408 || status >= 500))
    throw new ShareChangeUnconfirmed(error)
  if (error) throw error

  return data
}

export async function setResumeShareActive(
  id: string,
  active: boolean,
  revision: number,
) {
  const saved = await changeState(id, revision, active ? 'enable' : 'disable')

  // 旧客户端只有本机标记。服务端接管后保持停用，用户仍需主动设密。
  if (active && saved?.password_pending === true) {
    if (
      saved.id !== id ||
      saved.is_active !== false ||
      !Number.isSafeInteger(saved.settings_revision) ||
      saved.settings_revision < revision
    )
      throw new ShareChangeUnconfirmed()

    clearLegacyPasswordIntent(id)

    throw new SharePasswordRequired()
  }

  if (
    saved?.is_active !== active ||
    !Number.isSafeInteger(saved.settings_revision)
  )
    throw new ShareChangeUnconfirmed()
  if (saved.has_password) clearLegacyPasswordIntent(id)

  return saved
}

const revision = z.object({
  settings_revision: z.int().nonnegative(),
  is_active: z.boolean(),
  updated_at: z.string(),
})

const settingsResult = revision.extend({
  label: z.string().nullable(),
  expires_at: z.string().nullable(),
  has_password: z.boolean(),
  show_email: z.boolean(),
  show_phone: z.boolean(),
  allow_comments: z.boolean(),
})

const archiveResult = revision.extend({ archived_at: z.string() })

export async function updateResumeShareSettings(
  shareId: string,
  command: ShareSettingsWrite,
  assertCurrent?: (ownerId?: string) => void,
) {
  const {
    data: { session },
  } = await supabase.auth.getSession()

  const token = session?.access_token

  if (!session || !token) throw new Error('用户未登录')

  assertCurrent?.(session.user.id)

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
    if (response.status === 409 && payload?.error === 'password_required')
      throw new SharePasswordRequired()

    if (response.status >= 500 || response.status === 408)
      throw new ShareChangeUnconfirmed()

    throw new Error('更新分享设置失败，请稍后重试')
  }

  const result = await response.json().catch(() => null)
  const saved = settingsResult.safeParse(result?.settings)

  if (!result?.ok || !saved.success) throw new ShareChangeUnconfirmed()
  if (command.changes.password === null || saved.data.has_password)
    clearLegacyPasswordIntent(shareId)

  const { show_email, show_phone, allow_comments, ...patch } = saved.data

  return {
    ...patch,
    showEmail: show_email,
    showPhone: show_phone,
    allowComments: allow_comments,
  }
}

export async function archiveResumeShare(id: string, revision: number) {
  const result = archiveResult.safeParse(
    await changeState(id, revision, 'archive'),
  )

  if (!result.success) throw new ShareChangeUnconfirmed()

  const { archived_at, ...patch } = result.data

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
