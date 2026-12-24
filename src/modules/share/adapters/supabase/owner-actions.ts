import supabase from '@/lib/transport/supabase/client'
import {
  hasLegacyPasswordIntent,
  clearLegacyPasswordIntent,
} from './pending-activation'
import {
  UnknownActivationResult,
  ShareActivationRejected,
  SharePasswordRequired,
  ShareChangeUnconfirmed,
  ShareSettingsConflict,
} from '../../contracts/publication'
import type { ShareSettingsWrite } from '../../contracts/management'
import { getDatabaseFunctionUrl } from '@/lib/supabase/edge-functions'

async function changeState(
  id: string,
  expectedRevision: number,
  action: 'enable' | 'disable' | 'archive' | 'delete' | 'cancel_pending',
  operationId?: string,
) {
  const { data, error, status } = await supabase.rpc('change_share_state', {
    p_share_id: id,
    p_expected_revision: expectedRevision,
    p_action: action,
    p_operation_id: operationId ?? null,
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

export async function updateResumeShareSettings(
  shareId: string,
  command: ShareSettingsWrite,
  assertCurrent?: (ownerId?: string) => void,
): Promise<number> {
  const activating = 'activationOperationId' in command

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
      ...(activating
        ? {
            activate: true,
            activationOperationId: command.activationOperationId,
            expectedRevision: 0,
            password: command.password,
          }
        : { expectedRevision: command.expectedRevision, ...command.changes }),
    }),
  }).catch((error: unknown) => {
    if (activating)
      throw new UnknownActivationResult('尚未确认链接是否启用', {
        cause: error,
      })

    throw new ShareChangeUnconfirmed(error)
  })

  if (!response.ok) {
    if (activating && (response.status >= 500 || response.status === 408))
      throw new UnknownActivationResult('尚未确认链接是否启用')

    const payload = await response.json().catch(() => null)

    if (
      (response.status === 409 &&
        payload?.error === 'share_settings_conflict') ||
      (response.status === 404 && payload?.error === 'not_found')
    )
      throw new ShareSettingsConflict()
    if (response.status === 409 && payload?.error === 'password_required')
      throw new SharePasswordRequired()

    if (activating) {
      if (
        response.status === 400 &&
        [
          'label_too_long',
          'password_too_long',
          'invalid_expiry',
          'invalid_activation',
          'invalid_contact_policy',
        ].includes(payload?.error)
      )
        throw new ShareActivationRejected('分享设置不符合要求，请修改后重试')

      throw new UnknownActivationResult('尚未确认链接是否启用')
    }

    if (response.status >= 500 || response.status === 408)
      throw new ShareChangeUnconfirmed()

    throw new Error('更新分享设置失败，请稍后重试')
  }

  assertCurrent?.()

  const result = await response.json().catch(() => null)

  assertCurrent?.()

  if (!result?.ok || !Number.isSafeInteger(result.settingsRevision))
    throw new ShareChangeUnconfirmed()
  if (!activating && command.changes.password === null)
    clearLegacyPasswordIntent(shareId)

  return result.settingsRevision as number
}

export async function archiveResumeShare(
  id: string,
  revision: number,
): Promise<void> {
  await changeState(id, revision, 'archive')
}

export async function deleteResumeShare(
  id: string,
  revision: number,
): Promise<void> {
  const saved = await changeState(id, revision, 'delete')

  if (saved?.id !== id) throw new ShareChangeUnconfirmed()

  clearLegacyPasswordIntent(id)
}

export async function cancelPendingShare(
  id: string,
  operationId: string,
): Promise<void> {
  const saved = await changeState(id, 0, 'cancel_pending', operationId)

  if (saved?.id !== id) throw new ShareChangeUnconfirmed()
}
