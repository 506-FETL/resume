import supabase from '@/lib/transport/supabase/client'
import { needsPassword, confirmActivation } from './pending-activation'
import {
  UnknownActivationResult,
  SharePasswordRequired,
} from '../../contracts/publication'
import { getDatabaseFunctionUrl } from '@/lib/supabase/edge-functions'

/** 撤销 / 启用 */
export async function setResumeShareActive(
  shareId: string,
  isActive: boolean,
  protectedLink = false,
) {
  const guarded = isActive && (protectedLink || needsPassword(shareId))

  const query = supabase
    .from('resume_shares')
    .update({ is_active: isActive })
    .eq('id', shareId)

  // 密码条件与启用在同一条 UPDATE 内生效，避免先读后写之间的状态变化。
  if (guarded) query.eq('has_password', true)

  const { data, error } = await query
    .select('is_active,has_password,updated_at,view_count,last_viewed_at')
    .single()

  if (guarded && !data?.has_password) throw new SharePasswordRequired()
  if (error) throw error
  if (guarded) confirmActivation(shareId)

  return data
}

export async function updateResumeShareSettings(
  shareId: string,
  settings: {
    label: string | null
    expiresAt: string | null
    password: string | null | undefined
    allowComments: boolean
    showPhone?: boolean
    showEmail?: boolean
    activate?: true
  },
  assertCurrent?: (ownerId?: string) => void,
  verifyPassword = false,
): Promise<void> {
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
      label: settings.label,
      expiresAt: settings.expiresAt,
      allowComments: settings.allowComments,
      showPhone: settings.showPhone,
      showEmail: settings.showEmail,
      activate: settings.activate,
      ...(settings.password !== undefined
        ? { password: settings.password }
        : {}),
    }),
  }).catch((error: unknown) => {
    if (settings.activate)
      throw new UnknownActivationResult('尚未确认链接是否启用', {
        cause: error,
      })

    throw error
  })

  if (!response.ok) {
    if (
      settings.activate &&
      (response.status >= 500 || response.status === 408)
    )
      throw new UnknownActivationResult('尚未确认链接是否启用')

    const text = await response.text().catch(() => '')

    throw new Error(`更新分享设置失败: ${text}`)
  }

  if (
    !settings.activate &&
    settings.password &&
    (verifyPassword || needsPassword(shareId))
  ) {
    assertCurrent?.()

    const { data, error } = await supabase
      .from('resume_shares')
      .select('has_password')
      .eq('id', shareId)
      .single()

    if (error) throw error
    if (!data?.has_password) throw new SharePasswordRequired()

    confirmActivation(shareId)
  }
}

export async function archiveResumeShare(shareId: string): Promise<void> {
  const { error } = await supabase.rpc('archive_resume_share', {
    p_share_id: shareId,
  })

  if (error) throw error
}

export async function deleteResumeShare(shareId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_resume_share_permanently', {
    p_share_id: shareId,
  })

  if (error) throw error

  confirmActivation(shareId)
}
