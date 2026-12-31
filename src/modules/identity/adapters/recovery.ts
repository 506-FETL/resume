import supabase from '@/lib/transport/supabase/client'
import { recoveryCallback } from './callback'

export async function authorizeRecovery() {
  const { tokenHash, hasError, hasCode } = recoveryCallback

  if (hasError) return false

  const { error } = await supabase.auth.initialize()

  if (
    error ||
    (hasCode && new URL(window.location.href).searchParams.has('code'))
  )
    return false
  if (tokenHash) {
    const verified = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: 'recovery',
    })

    return !verified.error && !!verified.data.session
  }

  // 旧邮件由 SDK 交换会话，认证方式可能只标记为 otp。普通邮件登录也有 otp。
  const { data } = await supabase.auth.getClaims()

  return (
    data?.claims.amr?.some(
      (entry) =>
        typeof entry !== 'string' &&
        (entry.method === 'recovery' ||
          (recoveryCallback.implicitRecovery && entry.method === 'otp')),
    ) ?? false
  )
}

export async function updateRecoveryPassword(password: string) {
  const { data, error } = await supabase.auth.updateUser({ password })

  if (error) throw error
  if (!data.user?.id) throw new Error('密码重置未确认')
}
