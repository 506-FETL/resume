import supabase from '@/lib/transport/supabase/client'
import { useUserStore } from '../../store/account'

export async function getUserProfile() {
  const user = useUserStore.getState().currentUser

  if (!user) throw new Error('请先登录')

  const { data, error } = await supabase
    .from('profiles')
    .select('full_name, avatar_url, updated_at')
    .eq('id', user.id)
    .single()

  if (error) throw error
  if (!data) throw new Error('读取用户资料失败')

  return data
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

export async function changeAvatar(file: File) {
  const user = useUserStore.getState().currentUser

  if (!user) throw new Error('请先登录')

  const storage = supabase.storage.from('avatar')
  const base = new URL(storage.getPublicUrl('').data.publicUrl)

  const previous = ownedAvatarPath(
    user.id,
    user.user_metadata?.avatar_url,
    base,
  )

  const path = user.id + '/' + crypto.randomUUID()
  const { error } = await storage.upload(path, file, { upsert: false })

  if (error) throw error

  const url = storage.getPublicUrl(path).data.publicUrl
  const result = await supabase.auth.updateUser({ data: { avatar_url: url } })

  if (result.error) throw result.error
  if (result.data.user?.user_metadata?.avatar_url !== url)
    throw new Error('未能确认头像更新，请刷新后核对')

  // 新头像已生效，旧对象清理失败不影响本次更新。
  if (previous && previous !== path)
    await storage.remove([previous]).catch(() => undefined)

  return url
}

export async function updateProfile(
  field: 'email' | 'full_name',
  value: string,
) {
  const { data, error } = await supabase.auth.updateUser(
    field === 'email' ? { email: value } : { data: { full_name: value } },
  )

  if (error) throw error

  if (field === 'full_name') {
    if (data.user?.user_metadata?.full_name !== value)
      throw new Error('用户名保存未确认')

    return 'updated'
  }

  const email = value.toLowerCase()

  if (data.user?.email?.toLowerCase() === email) return 'updated'
  if (data.user?.new_email?.toLowerCase() === email) return 'pending'

  throw new Error('邮箱更换未确认')
}
