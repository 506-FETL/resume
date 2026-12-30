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

  // 旧邮件由 SDK 在页面加载前完成交换，普通登录也可能带回调参数。
  const { data } = await supabase.auth.getClaims()

  return (
    data?.claims.amr?.some(
      (method) => typeof method !== 'string' && method.method === 'recovery',
    ) ?? false
  )
}

export async function updateRecoveryPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password })

  if (error) throw error
}
