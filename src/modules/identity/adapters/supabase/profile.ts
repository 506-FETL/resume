import { isolatedAuth } from './isolated-auth'
import supabase from '@/lib/transport/supabase/client'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import { useUserStore } from '../account'

type ProfileField = 'avatar_url' | 'full_name' | 'email'

interface ProfileEdit {
  owner: string
  accountRevision: number
  field: ProfileField
  expected: string | null
}

export function beginProfileEdit(field: ProfileField): ProfileEdit | null {
  const { currentUser, accountRevision } = useUserStore.getState()

  if (!currentUser) return null

  const value =
    field === 'email' ? currentUser.email : currentUser.user_metadata[field]

  return {
    owner: currentUser.id,
    accountRevision,
    field,
    expected: typeof value === 'string' ? value : null,
  }
}

export function isCurrentProfileEdit(edit: ProfileEdit) {
  const { currentUser, accountRevision } = useUserStore.getState()

  return (
    currentUser?.id === edit.owner && accountRevision === edit.accountRevision
  )
}

async function requireSession(edit: ProfileEdit) {
  const { data, error } = await supabase.auth.getSession()
  const session = data.session

  if (
    error ||
    !session ||
    session.user.id !== edit.owner ||
    !isCurrentProfileEdit(edit)
  )
    throw new Error('账号已切换，请重新操作')

  const current = beginProfileEdit(edit.field)

  if (!current || current.expected !== edit.expected)
    throw new Error('资料已变化，请刷新后重新操作')

  return session
}

export async function getUserProfile() {
  const user = await getCurrentUser()

  if (!user) throw new Error('未登陆用户')

  const { data, error } = await supabase
    .from('profiles')
    .select('full_name, avatar_url, updated_at')
    .eq('id', user.id)
    .single()

  if (error) throw error

  return data
}

export { getCurrentUser }

export async function changeAvatar(file: File, edit: ProfileEdit) {
  if (edit.field !== 'avatar_url') throw new Error('头像选择已失效，请重新选择')

  const { user } = await requireSession(edit)

  // 两处引用可能已不一致，先记录各自旧文件；读失败时不启动替换。
  const { data: oldProfile, error: readErr } = await supabase
    .from('profiles')
    .select('avatar_url')
    .eq('id', user.id)
    .maybeSingle()

  if (readErr) throw readErr

  const storage = supabase.storage.from('avatar')
  const baseUrl = new URL(storage.getPublicUrl('').data.publicUrl)
  const oldPaths = new Set<string>()

  for (const oldAvatarUrl of [
    user.user_metadata?.avatar_url,
    oldProfile?.avatar_url,
  ]) {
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

      if (!oldPath.startsWith(`${user.id}/`) || oldPath.includes('\\')) continue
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
    path = `${user.id}/${crypto.randomUUID()}`
  } while (oldPaths.has(path))

  await requireSession(edit)

  const { error: upErr } = await storage.upload(path, file, {
    upsert: false,
  })

  if (upErr) throw upErr

  const { data } = storage.getPublicUrl(path)
  const avatarUrl = data.publicUrl

  // 后续失败或响应丢失时保留新旧对象，避免删除可能已经被引用的文件。
  await changeMetadata(edit, avatarUrl)

  // 两处引用均确认更新后才清理；清理失败不改变更换成功的结果。
  if (oldPaths.size && isCurrentProfileEdit(edit)) {
    try {
      await storage.remove([...oldPaths])
    } catch {
      // 旧文件保留可稍后清理，不影响新头像可用性。
    }
  }

  return avatarUrl
}

async function changeMetadata(edit: ProfileEdit, value: string) {
  const { field, owner, expected } = edit

  if (field === 'email') throw new Error('请选择邮箱更换操作')

  await requireSession(edit)

  const { data, error } = await supabase.auth.updateUser({
    data: {
      [field]: value,
      gresume_profile_edit: { owner, field, expected },
    },
  })

  if (error) throw error
  if (
    !isCurrentProfileEdit(edit) ||
    data.user?.id !== owner ||
    data.user.user_metadata[field] !== value
  )
    throw new Error('未能确认账号资料已更新，请刷新后核对')

  const { data: profile, error: readError } = await supabase
    .from('profiles')
    .select('full_name,avatar_url')
    .eq('id', owner)
    .single()

  if (readError || !profile || profile[field] !== value)
    throw new Error('未能确认账号资料已同步，请刷新后核对')
}

export async function updateProfile(edit: ProfileEdit, next: string) {
  const value = next.trim()

  if (!value) throw new Error('资料不能为空')
  if (edit.field === 'full_name') return changeMetadata(edit, value)
  if (edit.field !== 'email') throw new Error('请选择头像上传操作')

  const session = await requireSession(edit)

  // 邮箱确认由 Auth 单独处理，不写资料表或元数据。只在发起时的会话上发邮件。
  const bound = isolatedAuth('email')

  try {
    const { data, error } = await bound.setSession(session)

    if (
      error ||
      data.user?.id !== edit.owner ||
      (data.user.email ?? null) !== edit.expected ||
      !isCurrentProfileEdit(edit)
    )
      throw new Error('账号资料已变化，请重新操作')

    const result = await bound.updateUser({ email: value })

    if (result.error) throw result.error
    if (result.data.user?.id !== edit.owner) throw new Error('邮箱更换未确认')
  } finally {
    await bound.stopAutoRefresh()
  }
}
