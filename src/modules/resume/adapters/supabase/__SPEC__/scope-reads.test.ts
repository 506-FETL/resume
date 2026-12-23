import { expect, it } from 'vitest'
import {
  db,
  reject,
  resolveRequest,
  result,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { ownsCloudResume, readCloudResumeOverview } from '../scope-reads'

it('云端概览按账户一次取回总数和稳定排序的限量摘要', async () => {
  const data = [{ resume_id: 'one', display_name: null, type: 'default' }]

  resolveRequest.mockReturnValueOnce({
    data,
    count: 12,
    error: null,
    status: 200,
  })

  expect(await readCloudResumeOverview('owner', 1)).toEqual({
    data,
    count: 12,
    error: null,
  })

  expect(resolveRequest).toHaveBeenCalledTimes(1)
  expect(db.from).toHaveBeenCalledWith('resume_config')

  expect(db.select).toHaveBeenCalledWith('resume_id,display_name,type', {
    count: 'exact',
  })

  expect(db.eq).toHaveBeenCalledWith('user_id', 'owner')

  expect(db.order.mock.calls).toEqual([
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ])

  expect(db.limit).toHaveBeenCalledWith(1)
})

it('云端概览保留缺失计数和查询错误，交由调用方区分空列表与读取失败', async () => {
  const error = new Error('network')
  const response = { data: null, count: null, error }

  resolveRequest.mockReturnValueOnce(response)
  expect(await readCloudResumeOverview('owner', 3)).toEqual(response)
})

it('归属校验只查简历标识，同时按账户和简历过滤，缺行或查询失败均拒绝', async () => {
  result({ resume_id: 'resume' })
  expect(await ownsCloudResume('owner', 'resume')).toBe(true)
  expect(db.from).toHaveBeenCalledWith('resume_config')
  expect(db.select).toHaveBeenCalledWith('resume_id')

  expect(db.eq.mock.calls).toEqual([
    ['resume_id', 'resume'],
    ['user_id', 'owner'],
  ])

  expect(db.single).toHaveBeenCalledTimes(1)
  result(null)
  expect(await ownsCloudResume('other', 'resume')).toBe(false)
  reject('network')
  expect(await ownsCloudResume('owner', 'resume')).toBe(false)
})
