import { useUserStore, type SupabaseUser } from '../../store/account'
import { expect, it } from 'vitest'
import {
  db,
  bucket,
  user,
  result,
} from '../../../../lib/transport/supabase/__SPEC__/query-client'
import {
  getUserProfile,
  changeAvatar,
  updateProfile,
} from '../supabase/profile'

const file = new File(['img'], 'new.png')
const base = 'https://example.invalid/avatar/'

function prepare(authUrl: string) {
  useUserStore
    .getState()
    .setCurrentUser(
      user('owner', authUrl).data.session.user as unknown as SupabaseUser,
    )

  bucket.upload.mockResolvedValue({})

  db.auth.updateUser.mockImplementation(async ({ data }) => ({
    data: { user: { id: 'owner', user_metadata: data } },
  }))

  return () => changeAvatar(file)
}

it('只在 Auth 确认替换后清理本账号旧头像，不再读资料投影，清理失败仍返回新地址', async () => {
  const changeAvatar = prepare(base + 'owner/auth.jpg')

  bucket.remove.mockRejectedValueOnce(new Error('暂时离线'))

  const next = await changeAvatar()

  expect(next).toMatch(
    /^https:\/\/example\.invalid\/avatar\/owner\/[0-9a-f-]+$/,
  )

  expect(bucket.upload).toHaveBeenCalledWith(next.slice(base.length), file, {
    upsert: false,
  })

  expect(db.auth.updateUser).toHaveBeenCalledWith({
    data: {
      avatar_url: next,
    },
  })

  expect(db.rpc).not.toHaveBeenCalled()
  expect(db.upsert).not.toHaveBeenCalled()
  expect(db.from).not.toHaveBeenCalled()
  expect(db.auth.updateUser).toHaveBeenCalledBefore(bucket.remove)
  expect(bucket.remove).toHaveBeenCalledWith(['owner/auth.jpg'])
})

it.each([
  'https://external.invalid/avatar/owner/me',
  'bad-url',
  base + 'other/old',
  base + 'owner/a%5Cb',
  base + 'owner/x%2F..%2Fsecret',
])('跳过非本账户旧对象 %s', async (url) => {
  const changeAvatar = prepare(url)

  await changeAvatar()
  expect(bucket.remove).not.toHaveBeenCalled()
})

it('头像未发生替换时不删除原文件', async () => {
  const changeAvatar = prepare(base + 'owner/auth')

  db.auth.updateUser.mockResolvedValueOnce({
    data: { user: { id: 'owner', user_metadata: { avatar_url: 'stale' } } },
  })

  await expect(changeAvatar()).rejects.toThrow('未能确认')
  expect(bucket.remove).not.toHaveBeenCalled()
})

it('会话失效时拒绝读取，修改名称以 Auth 返回值为准', async () => {
  const { currentUser, setCurrentUser } = useUserStore.getState()

  setCurrentUser(null)
  await expect(getUserProfile()).rejects.toThrow('请先登录')
  setCurrentUser(currentUser)
  result({ full_name: '青' })
  expect(await getUserProfile()).toEqual({ full_name: '青' })
  expect(db.eq).toHaveBeenCalledWith('id', 'owner')
  expect(db.auth.getSession).not.toHaveBeenCalled()
  result(null)
  await expect(getUserProfile()).rejects.toThrow('读取用户资料失败')

  db.auth.updateUser.mockResolvedValue({
    data: { user: { id: 'owner', user_metadata: { full_name: '白' } } },
  })

  db.from.mockClear()

  await updateProfile('full_name', '白')

  expect(db.auth.updateUser).toHaveBeenCalledWith({
    data: {
      full_name: '白',
    },
  })

  expect(db.rpc).not.toHaveBeenCalled()
  expect(db.upsert).not.toHaveBeenCalled()
  expect(db.from).not.toHaveBeenCalled()
})

it('没有收到新用户名或邮箱的确认时不提示成功', async () => {
  db.auth.updateUser.mockResolvedValue({
    data: { user: { id: 'owner', user_metadata: { full_name: '旧名' } } },
  })

  await expect(updateProfile('full_name', '新名')).rejects.toThrow('未确认')

  await expect(updateProfile('email', 'next@example.invalid')).rejects.toThrow(
    '未确认',
  )
})

it('区分待验证邮箱和已生效的邮箱', async () => {
  const email = 'next@example.invalid'

  db.auth.updateUser.mockResolvedValueOnce({
    data: { user: { new_email: email } },
  })

  await expect(updateProfile('email', email)).resolves.toBe('pending')

  expect(db.auth.updateUser).toHaveBeenCalledWith({
    email: 'next@example.invalid',
  })

  db.auth.updateUser.mockResolvedValueOnce({ data: { user: { email } } })

  await expect(updateProfile('email', 'Next@example.invalid')).resolves.toBe(
    'updated',
  )
})
