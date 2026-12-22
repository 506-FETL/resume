import { expect, it } from 'vitest'
import {
  db,
  result,
  reject,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { listJobOptionPage, readReferralPosition } from '../job-options'

it('岗位选项沿用当前账号并按更新时间和编号倒序读取指定区间', async () => {
  const row = { id: 'j', company: '公司', position: '工程师' }

  result([row])
  await expect(listJobOptionPage('owner', 10, 11)).resolves.toEqual([row])
  expect(db.select).toHaveBeenCalledWith('id,company,position')
  expect(db.eq).toHaveBeenCalledWith('user_id', 'owner')

  expect(db.order.mock.calls).toEqual([
    ['updated_at', { ascending: false }],
    ['id', { ascending: false }],
  ])

  expect(db.range).toHaveBeenCalledWith(10, 20)
  reject('未授权')

  await expect(listJobOptionPage('owner', 0, 1)).rejects.toMatchObject({
    message: '未授权',
  })
})

it('转岗只读取同一账号原岗位名称，缺行仍允许使用页面默认名称', async () => {
  result({ position: '原岗位名称' })

  const referral = await readReferralPosition('owner', 'origin')

  expect(referral.data?.position).toBe('原岗位名称')
  expect(db.select).toHaveBeenCalledWith('position')

  expect(db.eq.mock.calls).toEqual([
    ['id', 'origin'],
    ['user_id', 'owner'],
  ])

  expect(db.maybeSingle).toHaveBeenCalledOnce()
  result(null)
  expect((await readReferralPosition('owner', 'missing')).data).toBeNull()
})
