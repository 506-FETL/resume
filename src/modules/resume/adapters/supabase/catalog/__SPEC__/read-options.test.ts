import { expect, it } from 'vitest'
import {
  db,
  reject,
  resolveRequest,
  result,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { readLatestVersions } from '@/composition/resume/catalog/activity'
import { listRelationOptions } from '../relations'
import { listHistoryResumeOptions } from '../history'
import { getShareVersionOption, listRecentResumeOptions } from '../share'
import { listResumeHistoryShareOptions } from '../versions'

it('工作台版本动态一次联表，同时核对两侧的归属，按时间和编号只取最近五项', async () => {
  const row = {
    resume_id: 'a',
    version_no: 1,
    resume: { display_name: '名称' },
  }

  result([row])

  expect(await readLatestVersions('me')).toEqual({ data: [row], error: null })
  expect(db.from).toHaveBeenCalledExactlyOnceWith('resume_config_versions')

  expect(db.select).toHaveBeenCalledExactlyOnceWith(
    'resume_id,version_no,created_at,source_type,resume:resume_config!resume_config_versions_resume_id_fkey!inner(display_name)',
  )

  expect(db.eq.mock.calls).toEqual([
    ['user_id', 'me'],
    ['resume.user_id', 'me'],
  ])

  expect(db.order.mock.calls).toEqual([
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ])

  expect(db.limit).toHaveBeenCalledExactlyOnceWith(5)
  expect(db.auth.getSession).not.toHaveBeenCalled()

  reject('无权访问')

  expect(await readLatestVersions('other')).toMatchObject({
    data: null,
    error: { message: '无权访问' },
  })

  expect(db.eq).toHaveBeenLastCalledWith('resume.user_id', 'other')
})

it('档案关联候选只取名称和精确计数，可取消，越界时保留重置页码的错误码', async () => {
  const data = [{ resume_id: 'a', display_name: '名称' }]
  const { signal } = new AbortController()

  resolveRequest.mockReturnValueOnce({
    data,
    count: 11,
    error: null,
    status: 200,
  })

  const response = listRelationOptions('me', 10, signal)

  expect(response).not.toHaveProperty('select')
  expect(await response).toEqual({ data, count: 11, error: null })

  expect(db.select).toHaveBeenCalledExactlyOnceWith('resume_id,display_name', {
    count: 'exact',
  })

  expect(db.eq).toHaveBeenCalledExactlyOnceWith('user_id', 'me')
  expect(db.range).toHaveBeenCalledExactlyOnceWith(10, 19)

  expect(db.order.mock.calls).toEqual([
    ['updated_at', { ascending: false, nullsFirst: false }],
    ['resume_id', { ascending: false }],
  ])

  expect(db.abortSignal).toHaveBeenCalledExactlyOnceWith(signal)
  expect(db.retry).toHaveBeenCalledExactlyOnceWith(false)

  reject('越界', { code: 'PGRST103' })

  expect(await listRelationOptions('me', 20, signal)).toEqual({
    data: null,
    count: null,
    error: { code: 'PGRST103' },
  })
})

it('历史候选按页读取模板引用，旧数据沿用原兜底且不更新修订', async () => {
  result([
    {
      resume_id: 'r',
      display_name: ' ',
      type: 'basic',
      updated_at: 'now',
      template_binding: null,
    },
  ])

  expect(await listHistoryResumeOptions('owner', 4, 2)).toEqual([
    {
      resumeId: 'r',
      displayName: '未命名简历',
      type: 'default',
      updatedAt: 'now',
      templateBinding: null,
    },
  ])

  expect(db.select).toHaveBeenCalledExactlyOnceWith(
    'resume_id,display_name,type,updated_at,template_binding',
  )

  expect(db.eq).toHaveBeenCalledExactlyOnceWith('user_id', 'owner')
  expect(db.range).toHaveBeenCalledExactlyOnceWith(4, 5)

  expect(db.order.mock.calls).toEqual([
    ['updated_at', { ascending: false }],
    ['resume_id', { ascending: false }],
  ])

  expect(db.update).not.toHaveBeenCalled()
})

it('最近候选保留多取一条判断下页的约定，版本候选按用户和简历限定冻结版本', async () => {
  result([{ resume_id: 'r', display_name: null }])

  expect(await listRecentResumeOptions('me', 20)).toEqual([
    { resume_id: 'r', display_name: '未命名简历' },
  ])

  expect(db.range).toHaveBeenCalledExactlyOnceWith(20, 40)

  expect(db.order.mock.calls).toEqual([
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ])

  result(null)
  expect(await getShareVersionOption('me', 'r', 2)).toBeNull()
  result([{ id: 2 }])
  expect(await listResumeHistoryShareOptions('r')).toEqual([{ id: 2 }])

  expect(db.eq.mock.calls).toEqual([
    ['user_id', 'me'],
    ['user_id', 'me'],
    ['resume_id', 'r'],
    ['id', 2],
    ['status', 'frozen'],
    ['resume_id', 'r'],
    ['user_id', 'owner'],
    ['status', 'frozen'],
  ])

  expect(db.select.mock.calls).toEqual([
    ['resume_id,display_name'],
    ['id,version_no,version_name,milestone_name,created_at'],
    ['id,version_no,version_name,milestone_name,created_at'],
  ])

  expect(db.auth.getSession).toHaveBeenCalledTimes(1)
})
