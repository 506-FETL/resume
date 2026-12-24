import type { MetadataEdit, ProfileSession } from '../../application/profile'
import { isolatedAuth } from './isolated-auth'
import supabase from '@/lib/transport/supabase/client'
import { readSessionUser } from '@/lib/transport/supabase/session'

export async function getUserProfile() {
  const user = await readSessionUser()

  if (!user) throw new Error('未登陆用户')

  const { data, error } = await supabase
    .from('profiles')
    .select('full_name, avatar_url, updated_at')
    .eq('id', user.id)
    .single()

  if (error) throw error

  return data
}

export async function readProfileSession(): Promise<ProfileSession | null> {
  const { data, error } = await supabase.auth.getSession()
  const session = data.session

  if (error || !session) return null

  return {
    owner: session.user.id,
    // 只在本次已核对的会话上更换邮箱，凭证留在适配器内。
    async requestEmail(next, accepts) {
      const bound = isolatedAuth('email')

      try {
        const { data, error } = await bound.setSession(session)

        if (
          error ||
          !data.user ||
          !accepts(data.user.id, data.user.email ?? null)
        )
          throw new Error('账号资料已变化，请重新操作')

        const result = await bound.updateUser({ email: next })

        if (result.error) throw result.error

        return result.data.user?.id
      } finally {
        await bound.stopAutoRefresh()
      }
    },
  }
}

function ownedAvatarPath(owner: string, value: unknown, base: URL) {
  if (typeof value !== 'string') return

  try {
    const url = new URL(value)

    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname))
      return

    const path = decodeURIComponent(url.pathname.slice(base.pathname.length))

    if (!path.startsWith(owner + '/') || path.includes('\\')) return
    if (path.split('/').some((part) => !part || part === '.' || part === '..'))
      return

    return path
  } catch {
    // 外部或失效 URL 不属于本账号可清理的对象。
    return
  }
}

export function prepareAvatar(owner: string, currentUrl: unknown) {
  const storage = supabase.storage.from('avatar')
  const base = new URL(storage.getPublicUrl('').data.publicUrl)
  const previous = ownedAvatarPath(owner, currentUrl, base)
  const path = owner + '/' + crypto.randomUUID()

  return {
    async upload(file: File) {
      const { error } = await storage.upload(path, file, { upsert: false })

      if (error) throw error

      return storage.getPublicUrl(path).data.publicUrl
    },
    removePrevious:
      previous && previous !== path
        ? async () => {
            await storage.remove([previous])
          }
        : undefined,
  }
}

export async function updateMetadata(edit: MetadataEdit, value: string) {
  const { data, error } = await supabase.auth.updateUser({
    data: {
      [edit.field]: value,
      gresume_profile_edit: edit,
    },
  })

  if (error) throw error

  return data.user
    ? { owner: data.user.id, value: data.user.user_metadata?.[edit.field] }
    : null
}
