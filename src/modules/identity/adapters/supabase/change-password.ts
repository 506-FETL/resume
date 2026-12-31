import { useUserStore } from '../../store/account'
import supabase from '@/lib/transport/supabase/client'

export async function changePassword(previous: string, next: string) {
  const email = useUserStore.getState().currentUser?.email

  if (!email) return 'missing-user'

  // 自托管环境可能没有开启强制验证旧密码。
  const verified = await supabase.auth.signInWithPassword({
    email,
    password: previous,
  })

  if (verified.error?.code === 'invalid_credentials')
    return 'incorrect-password'
  if (verified.error) throw verified.error

  const changed = await supabase.auth.updateUser({
    password: next,
    current_password: previous,
  })

  if (changed.error) throw changed.error

  return 'updated'
}
