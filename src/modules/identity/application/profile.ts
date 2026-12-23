type ProfileAttribute = 'full_name' | 'avatar_url'

type ProfileField = ProfileAttribute | 'email'

interface ProfileEdit {
  readonly owner: string
  readonly accountRevision: number
  readonly field: ProfileField
  readonly expected: string | null
}

export interface ProfileSession {
  owner: string
  avatarUrl: unknown
  requestEmail(
    next: string,
    accepts: (owner: string, email: string | null) => boolean,
  ): Promise<string | undefined>
}

export interface MetadataEdit {
  owner: string
  field: ProfileAttribute
  expected: string | null
}

interface ProfilePorts {
  readProfileAccount():
    | ({
        id: string
        accountRevision: number
      } & Record<ProfileField, unknown>)
    | null
  readProfileSession(): Promise<ProfileSession | null>
  prepareAvatar(
    owner: string,
    currentUrl: unknown,
  ): Promise<{
    upload(file: File): Promise<string>
    removePrevious?: () => Promise<void>
  }>
  updateMetadata(
    edit: MetadataEdit,
    value: string,
  ): Promise<{ owner: string; value: unknown } | null>
  readProfileValue(owner: string, field: ProfileAttribute): Promise<unknown>
}

export function createProfileEditor(ports: ProfilePorts) {
  function beginProfileEdit(field: ProfileField): ProfileEdit | null {
    const account = ports.readProfileAccount()

    if (!account) return null

    const value = account[field]

    return {
      owner: account.id,
      accountRevision: account.accountRevision,
      field,
      expected: typeof value === 'string' ? value : null,
    }
  }

  function isCurrentProfileEdit(edit: ProfileEdit) {
    const account = ports.readProfileAccount()

    return (
      account?.id === edit.owner &&
      account.accountRevision === edit.accountRevision
    )
  }

  async function requireSession(edit: ProfileEdit) {
    const session = await ports.readProfileSession()

    if (!session || session.owner !== edit.owner || !isCurrentProfileEdit(edit))
      throw new Error('账号已切换，请重新操作')

    const current = beginProfileEdit(edit.field)

    if (!current || current.expected !== edit.expected)
      throw new Error('资料已变化，请刷新后重新操作')

    return session
  }

  async function changeMetadata(edit: ProfileEdit, value: string) {
    const { field, owner, expected } = edit

    if (field === 'email') throw new Error('请选择邮箱更换操作')

    await requireSession(edit)

    const saved = await ports.updateMetadata({ owner, field, expected }, value)

    if (
      !isCurrentProfileEdit(edit) ||
      saved?.owner !== owner ||
      saved.value !== value
    )
      throw new Error('未能确认账号资料已更新，请刷新后核对')

    if ((await ports.readProfileValue(owner, field)) !== value)
      throw new Error('未能确认账号资料已同步，请刷新后核对')
  }

  async function changeAvatar(file: File, edit: ProfileEdit) {
    if (edit.field !== 'avatar_url')
      throw new Error('头像选择已失效，请重新选择')

    const session = await requireSession(edit)
    const avatar = await ports.prepareAvatar(session.owner, session.avatarUrl)

    await requireSession(edit)

    const avatarUrl = await avatar.upload(file)

    // 账号与资料投影都确认后才能清理。写入结果未知时保留新旧文件。
    await changeMetadata(edit, avatarUrl)

    if (avatar.removePrevious && isCurrentProfileEdit(edit)) {
      try {
        await avatar.removePrevious()
      } catch {
        // 旧文件清理失败不能把已经生效的头像更新报成失败。
      }
    }

    return avatarUrl
  }

  async function updateProfile(edit: ProfileEdit, next: string) {
    const value = next.trim()

    if (!value) throw new Error('资料不能为空')
    if (edit.field === 'full_name') return changeMetadata(edit, value)
    if (edit.field !== 'email') throw new Error('请选择头像上传操作')

    const session = await requireSession(edit)

    const owner = await session.requestEmail(
      value,
      (owner, email) =>
        owner === edit.owner &&
        email === edit.expected &&
        isCurrentProfileEdit(edit),
    )

    if (owner !== edit.owner) throw new Error('邮箱更换未确认')
  }

  return { beginProfileEdit, isCurrentProfileEdit, changeAvatar, updateProfile }
}
