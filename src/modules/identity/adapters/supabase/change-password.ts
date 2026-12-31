import { useUserStore } from '../../store/account'
import supabase from '@/lib/transport/supabase/client'

export async function changePassword(previous: string, next: string) {
  const user = useUserStore.getState().currentUser

  if (!user?.email) return 'missing-user'

  // 自托管环境可能没有开启强制验证旧密码。
  const verified = await supabase.auth.signInWithPassword({
    email: user.email,
    password: previous,
  })

  if (verified.error?.code === 'invalid_credentials')
    return 'incorrect-password'
  if (verified.error) throw verified.error
  if (verified.data.user.id !== user.id) return 'missing-user'

  const changed = await supabase.auth.updateUser({
    password: next,
    current_password: previous,
  })

  if (changed.error) throw changed.error
  if (changed.data.user?.id !== user.id) throw new Error('密码修改未确认')

  return 'updated'
}
