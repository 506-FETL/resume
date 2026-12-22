import { it, expect, vi } from 'vitest'
import {
  db,
  notify,
  result,
  reject,
  resolveRequest,
} from '../../__SPEC__/query-client'
import { getResumeOptions, getResumeSummaries } from '../list/summaries'
import * as library from '../list/library'
import * as ats from '../ats'
import {
  bindJobResume,
  readJobContext,
  readJobContextDescription,
} from '@/lib/job-context'
import { collectPages } from '../../pagination'

const { subscribe } = vi.hoisted(() => ({ subscribe: vi.fn() }))

vi.mock('@/store/user', () => ({
  default: { getState: () => ({ currentUser: { id: 'owner' } }), subscribe },
}))

const id = crypto.randomUUID()
const item = { resume_id: id, display_name: '原始', type: 'default' }

const job = {
  id,
  user_id: 'owner',
  company: '单位',
  position: '开发',
  resume_id: id,
  resume: item,
}

it('简历选项按页取最少字段，摘要限制数量且不做模板修复', async () => {
  result(Array(500).fill(item))
  result([item])
  expect(await getResumeOptions()).toHaveLength(501)

  expect(db.range.mock.calls).toEqual([
    [0, 499],
    [500, 999],
  ])

  expect(db.select).toHaveBeenCalledWith('id,resume_id,display_name,type')
  result([{ ...item, template_binding: { bad: true } }])
  expect(await getResumeSummaries(3)).toMatchObject([{ templateBinding: null }])
  expect(db.range).toHaveBeenLastCalledWith(0, 2)
  expect(db.update).not.toHaveBeenCalled()
  await expect(collectPages(async () => [], 0)).rejects.toThrow('正整数')
})

it('列表各筛选条件独立，搜索传正文，父简历分批取名称', async () => {
  for (const filter of ['roots', 'variants', 'pending'] as const) {
    result([{ ...item, derived_match_rate: '80' }])

    expect(
      await library.getResumeLibraryPage('owner', filter, 20, 99),
    ).toMatchObject([{ derived_match_rate: null, isOffline: false }])
  }

  expect(db.is).toHaveBeenCalledWith('parent_resume_id', null)
  expect(db.eq).toHaveBeenCalledWith('derived_status', 'ready')
  expect(db.in).toHaveBeenCalledWith('derived_status', ['generating', 'failed'])
  expect(db.range).toHaveBeenLastCalledWith(20, 29)
  result([])
  await library.getResumeLibraryPage('owner', 'all', 10, 10, '经历')

  expect(db.rpc).toHaveBeenLastCalledWith(
    'search_resume_library_page',
    expect.objectContaining({ p_query: '经历', p_offset: 10 }),
  )

  result([item])

  expect(await library.getResumeLibraryOptionsPage('owner', 0)).toMatchObject([
    { isOffline: false },
  ])

  const ids = Array.from({ length: 11 }, (_, i) => String(i))

  result(ids.slice(0, 10).map((resume_id) => ({ resume_id })))
  result([{ resume_id: '10' }])
  expect(await library.getResumeLibraryParents('owner', ids)).toHaveLength(11)

  expect(db.in.mock.calls.slice(-2)).toEqual([
    ['resume_id', ids.slice(0, 10)],
    ['resume_id', ['10']],
  ])

  result({ all: -1 })

  await expect(library.getResumeLibraryCounts('owner', '经历')).rejects.toThrow(
    '数量',
  )
})

it('已知简历按目标取报告，最近一份报告与简历可分别缺失', async () => {
  result({ ...item, reports: [] })

  expect(await ats.readLatestAtsSelection(id)).toEqual({
    resume: item,
    report: null,
  })

  expect(db.eq).toHaveBeenCalledWith('reports.user_id', 'owner')
  result({ id: 1, resume: null })

  expect(await ats.readLatestAtsSelection(null)).toEqual({
    resume: null,
    report: { id: 1 },
  })

  result(null)

  expect(await ats.readLatestAtsSelection(id)).toEqual({
    resume: null,
    report: null,
  })

  result([{ id: 2 }])
  expect(await ats.getAtsFromUserId(id)).toEqual([{ id: 2 }])
  result({ id: 2 })
  expect(await ats.getAtsReport(2)).toEqual({ id: 2 })
})

it('评分摘要和最新问题按报告编号合并，零分不误作缺失', async () => {
  result([
    { id: 2, overall_score: 0 },
    { id: 1, overall_score: null },
  ])

  result([{ id: 2, findings: { reading: [] } }])

  expect(await ats.listAtsSummaries()).toEqual([
    { id: 2, summary: { overall_score: 0 }, findings: { reading: [] } },
    { id: 1, summary: null, findings: null },
  ])
})

it('评估结果丢弃非可写字段，只有写成功后刷新统计', async () => {
  await expect(ats.createAtsConfig({ resume_id: '' })).rejects.toThrow('缺少')

  const payload = { resume_id: id, id: 99, user_id: 'other', todo_items: [] }

  reject('failed')

  await expect(ats.createAtsConfig(payload)).rejects.toMatchObject({
    message: 'failed',
  })

  expect(notify).not.toHaveBeenCalled()
  result({ id: 2 })
  expect(await ats.createAtsConfig(payload)).toMatchObject({ id: 2 })

  expect(db.insert).toHaveBeenLastCalledWith({
    user_id: 'owner',
    resume_id: id,
    todo_items: [],
  })

  result({ id: 2 })
  await ats.updateAtsConfig(2, { todo_items: ['检查'] })
  result(null)
  await ats.updateFixChecklist([], 2)
  expect(notify.mock.calls).toEqual([['owner', 'ats', 'trend']])
})

it('岗位上下文区分无权限、准备简历不可用、尚未绑定和已知空描述', async () => {
  await expect(readJobContext('x')).rejects.toThrow('地址无效')
  result(null)
  await expect(readJobContext(id)).rejects.toThrow('访问权限')
  result({ ...job, resume: null })
  await expect(readJobContext(id)).rejects.toThrow('简历不可用')
  result({ ...job, resume: null, resume_id: null })

  await expect(
    readJobContextDescription(await readJobContext(id)),
  ).rejects.toThrow('还没有准备')

  result({ ...job, jd_text: null })
  expect(await readJobContextDescription(await readJobContext(id))).toBe('')
})

it('描述延后读取，失败后重试共用同一请求，必须核对绑定简历', async () => {
  result(job)

  const context = await readJobContext(id, new AbortController().signal, false)

  expect(db.select.mock.calls[0][0]).not.toContain('jd_text')
  reject('offline')
  await expect(readJobContextDescription(context)).rejects.toThrow('重试')
  result({ jd_text: '原文' })

  expect(
    await Promise.all([
      readJobContextDescription(context),
      readJobContextDescription(context),
    ]),
  ).toEqual(['原文', '原文'])

  expect(resolveRequest).toHaveBeenCalledTimes(3)
  expect(db.eq).toHaveBeenLastCalledWith('resume_id', id)
})

it('关联先校验云端归属，缺行不通知，成功直接读回岗位及简历名称', async () => {
  result(null)
  await expect(bindJobResume(id, id)).rejects.toThrow('自己的云端简历')
  expect(db.update).not.toHaveBeenCalled()
  result(item)
  reject('missing', { code: 'PGRST116' })
  await expect(bindJobResume(id, id)).rejects.toThrow('权限')
  expect(notify).not.toHaveBeenCalled()
  result(item)
  result(job)

  expect(await bindJobResume(id, id)).toMatchObject({
    resumeId: id,
    resumeName: '原始',
  })

  expect(notify).toHaveBeenCalledWith('owner', 'jobs')
})
