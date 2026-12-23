import { expect, it } from 'vitest'
import {
  db,
  bucket,
  user,
  result,
} from '../../../../lib/transport/supabase/__SPEC__/query-client'
import {
  readProfileSession,
  getUserProfile,
  prepareAvatar,
  updateMetadata,
} from '../supabase/profile'

import { createProfileEditor } from '../../application/profile'

function editor(avatarUrl: string | null, revision: () => number = () => 1) {
  return createProfileEditor({
    readProfileAccount: () => ({
      id: 'owner',
      accountRevision: revision(),
      full_name: '青',
      avatar_url: avatarUrl,
      email: null,
    }),
    readProfileSession,
    prepareAvatar,
    updateMetadata,
  })
}

const file = new File(['img'], 'new.png')
const base = 'https://example.invalid/avatar/'

function prepare(authUrl: string, revision?: () => number) {
  db.auth.getSession.mockResolvedValue(user('owner', authUrl))
  bucket.upload.mockResolvedValue({})

  db.auth.updateUser.mockImplementation(async ({ data }) => ({
    data: { user: { id: 'owner', user_metadata: data } },
  }))

  const session = editor(authUrl, revision)
  const edit = session.beginProfileEdit('avatar_url')!

  return () => session.changeAvatar(file, edit)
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
      gresume_profile_edit: {
        field: 'avatar_url',
        owner: 'owner',
        expected: base + 'owner/auth.jpg',
      },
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

it.each(['another', 'owner'])(
  '账号或返回值不匹配时保留原文件 %s',
  async (id) => {
    const changeAvatar = prepare(base + 'owner/auth')

    db.auth.updateUser.mockResolvedValueOnce({
      data: { user: { id, user_metadata: { avatar_url: 'stale' } } },
    })

    await expect(changeAvatar()).rejects.toThrow('未能确认')
    expect(bucket.remove).not.toHaveBeenCalled()
  },
)

it('上传期间换账号再切回来不提交旧头像，也不删除任何文件', async () => {
  let revision = 1
  const save = prepare(base + 'owner/old', () => revision)

  bucket.upload.mockImplementationOnce(async () => {
    revision += 2

    return {}
  })

  await expect(save()).rejects.toThrow('账号已切换')
  expect(db.auth.updateUser).not.toHaveBeenCalled()
  expect(bucket.remove).not.toHaveBeenCalled()
})

it('会话失效时拒绝读取，修改名称以 Auth 返回值为准', async () => {
  db.auth.getSession
    .mockResolvedValueOnce({ data: { session: null }, error: new Error() })
    .mockResolvedValueOnce({ data: { session: null } })

  expect(await readProfileSession()).toBeNull()
  await expect(getUserProfile()).rejects.toThrow('未登陆')
  result({ full_name: '青' })
  expect(await getUserProfile()).toEqual({ full_name: '青' })
  expect(db.eq).toHaveBeenCalledWith('id', 'owner')

  const session = editor(null)

  db.auth.updateUser.mockResolvedValue({
    data: { user: { id: 'owner', user_metadata: { full_name: '白' } } },
  })

  db.from.mockClear()

  await session.updateProfile(session.beginProfileEdit('full_name')!, ' 白 ')

  expect(db.auth.updateUser).toHaveBeenCalledWith({
    data: {
      full_name: '白',
      gresume_profile_edit: {
        owner: 'owner',
        field: 'full_name',
        expected: '青',
      },
    },
  })

  expect(db.rpc).not.toHaveBeenCalled()
  expect(db.upsert).not.toHaveBeenCalled()
  expect(db.from).not.toHaveBeenCalled()
})
