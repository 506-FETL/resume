import { accountIdentity } from '../account'
import supabase from '@/lib/transport/supabase/client'
import { isolatedAuth } from './isolated-auth'

type PasswordOwner = ReturnType<typeof accountIdentity.getState>

export async function changePassword(
  owner: PasswordOwner,
  previous: string,
  next: string,
) {
  const current = () => {
    const latest = accountIdentity.getState()

    return (
      owner.userId === latest.userId &&
      owner.accountRevision === latest.accountRevision
    )
  }

  if (!owner.userId || !current()) return 'missing-user'

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user?.email || user.id !== owner.userId || !current())
    return 'missing-user'

  const auth = isolatedAuth('password')
  let signedIn = false

  try {
    const verified = await auth.signInWithPassword({
      email: user.email,
      password: previous,
    })

    if (verified.error) {
      if (verified.error.code === 'invalid_credentials')
        return 'incorrect-password'

      throw verified.error
    }

    signedIn = true

    if (verified.data.user?.id !== owner.userId || !current())
      return 'missing-user'

    const changed = await auth.updateUser({
      password: next,
      current_password: previous,
    })

    if (changed.error) throw changed.error
    if (changed.data.user?.id !== owner.userId)
      throw new Error('无法确认密码修改结果')

    return 'updated'
  } finally {
    // 仅结束本次验证创建的临时会话。清理失败不能把已更新的密码报告为失败。
    if (signedIn) await auth.signOut({ scope: 'local' }).catch(() => undefined)

    await auth.stopAutoRefresh()
  }
}
