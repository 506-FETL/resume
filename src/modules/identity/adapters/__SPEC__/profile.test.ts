import { expect, it } from 'vitest'
import {
  db,
  bucket,
  user,
  result,
  resolveRequest,
  reject,
} from '../../../../lib/transport/supabase/__SPEC__/query-client'
import {
  getCurrentUser,
  getUserProfile,
  changeAvatar,
  updateProfile,
} from '../supabase/profile'

const file = new File(['img'], 'new.png')
const base = 'https://example.invalid/avatar/'

function prepare(authUrl: string, profileUrl: string) {
  db.auth.getSession.mockResolvedValue(user('owner', authUrl))
  result({ avatar_url: profileUrl })
  bucket.upload.mockResolvedValue({})

  db.auth.updateUser.mockImplementation(async ({ data }) => ({
    data: { user: { id: 'owner', user_metadata: data } },
  }))

  resolveRequest.mockImplementation(() => ({
    data: { avatar_url: db.upsert.mock.calls.at(-1)![0].avatar_url },
  }))
}

it('两份引用均写回后再清理各自旧头像，清理失败仍返回新地址', async () => {
  prepare(base + 'owner/auth.jpg', base + 'owner/profile.png')
  bucket.remove.mockRejectedValueOnce(new Error('暂时离线'))

  const next = await changeAvatar(file)

  expect(next).toMatch(
    /^https:\/\/example\.invalid\/avatar\/owner\/[0-9a-f-]+$/,
  )

  expect(bucket.upload).toHaveBeenCalledWith(next.slice(base.length), file, {
    upsert: false,
  })

  expect(db.auth.updateUser).toHaveBeenCalledWith({
    data: { avatar_url: next },
  })

  expect(db.upsert).toHaveBeenCalledBefore(bucket.remove)

  expect(bucket.remove).toHaveBeenCalledWith([
    'owner/auth.jpg',
    'owner/profile.png',
  ])
})

it.each([
  'https://external.invalid/avatar/owner/me',
  'bad-url',
  base + 'other/old',
  base + 'owner/a%5Cb',
  base + 'owner/x%2F..%2Fsecret',
])('跳过非本账户旧对象 %s', async (url) => {
  prepare(url, url)
  await changeAvatar(file)
  expect(bucket.remove).not.toHaveBeenCalled()
})

it.each(['read', 'auth', 'profile'])('%s 未确认时保留原对象', async (step) => {
  if (step === 'read') reject('无法读取')

  prepare(base + 'owner/auth', base + 'owner/profile')

  if (step === 'auth')
    db.auth.updateUser.mockResolvedValueOnce({
      data: { user: { id: 'another' } },
    })
  if (step === 'profile') result({ avatar_url: 'stale' })

  await expect(changeAvatar(file)).rejects.toMatchObject({
    message: expect.stringMatching(/未确认|无法读取/),
  })

  expect(bucket.remove).not.toHaveBeenCalled()

  if (step === 'read') expect(bucket.upload).not.toHaveBeenCalled()
})

it('会话失效不读取用户信息，更新个人信息只同步名称和头像', async () => {
  db.auth.getSession
    .mockResolvedValueOnce({ error: new Error() })
    .mockResolvedValueOnce({ data: { session: null } })

  expect(await getCurrentUser()).toBeNull()
  await expect(getUserProfile()).rejects.toThrow('未登陆')
  result({ full_name: '青' })
  expect(await getUserProfile()).toEqual({ full_name: '青' })
  expect(db.eq).toHaveBeenCalledWith('id', 'owner')
  db.auth.updateUser.mockResolvedValue({})
  result(null)

  await updateProfile({
    data: { full_name: '白', avatar_url: 'image', private: 'x' },
  })

  expect(db.upsert.mock.calls[0][0]).toEqual({
    id: 'owner',
    full_name: '白',
    avatar_url: 'image',
    updated_at: expect.any(String),
  })
})
