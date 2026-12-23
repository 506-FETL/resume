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
    avatarUrl: session.user.user_metadata?.avatar_url,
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

export async function prepareAvatar(owner: string, currentUrl: unknown) {
  // 两处引用可能已不一致，先记录各自旧文件；读失败时不启动替换。
  const { data: oldProfile, error: readErr } = await supabase
    .from('profiles')
    .select('avatar_url')
    .eq('id', owner)
    .maybeSingle()

  if (readErr) throw readErr

  const storage = supabase.storage.from('avatar')
  const baseUrl = new URL(storage.getPublicUrl('').data.publicUrl)
  const oldPaths = new Set<string>()

  for (const oldAvatarUrl of [currentUrl, oldProfile?.avatar_url]) {
    if (typeof oldAvatarUrl !== 'string') continue

    try {
      const url = new URL(oldAvatarUrl)

      if (
        url.origin !== baseUrl.origin ||
        !url.pathname.startsWith(baseUrl.pathname)
      )
        continue

      const oldPath = decodeURIComponent(
        url.pathname.slice(baseUrl.pathname.length),
      )

      if (!oldPath.startsWith(`${owner}/`) || oldPath.includes('\\')) continue
      if (
        oldPath
          .split('/')
          .some((part) => !part || part === '.' || part === '..')
      )
        continue

      oldPaths.add(oldPath)
    } catch {
      // 外部、无效或无法安全解析的 URL 不属于可清理对象。
    }
  }

  // 每次上传使用独立路径，禁止覆盖仍被任一引用使用的旧对象。
  let path: string

  do {
    path = `${owner}/${crypto.randomUUID()}`
  } while (oldPaths.has(path))

  return {
    async upload(file: File) {
      const { error } = await storage.upload(path, file, { upsert: false })

      if (error) throw error

      return storage.getPublicUrl(path).data.publicUrl
    },
    removePrevious: oldPaths.size
      ? async () => {
          await storage.remove([...oldPaths])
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

export async function readProfileValue(
  owner: string,
  field: MetadataEdit['field'],
) {
  const { data, error } = await supabase
    .from('profiles')
    .select('full_name,avatar_url')
    .eq('id', owner)
    .single()

  return error ? undefined : data?.[field]
}
