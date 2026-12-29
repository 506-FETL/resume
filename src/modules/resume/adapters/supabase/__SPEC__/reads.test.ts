import { it, expect } from 'vitest'
import {
  db,
  notify,
  result,
  reject,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { getResumeSummaries } from '../catalog/summaries'
import * as library from '../catalog/library'
import { readLatestAtsSelection } from '@/modules/optimization/adapters/reports-service'
import * as ats from '../../../../optimization/adapters/ats'
import { collectPages } from '../../../../../lib/transport/supabase/pagination'

const id = crypto.randomUUID()
const item = { resume_id: id, display_name: '原始', type: 'default' }

it('摘要按页读取，指定数量时限制结果且不改写模板', async () => {
  result(Array(200).fill(item))
  result([item])
  expect(await getResumeSummaries()).toHaveLength(201)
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

  expect(await readLatestAtsSelection(id)).toEqual({
    resume: item,
    report: null,
  })

  expect(db.eq).toHaveBeenCalledWith('reports.user_id', 'owner')
  result({ id: 1, resume: null })

  expect(await readLatestAtsSelection(null)).toEqual({
    resume: null,
    report: { id: 1 },
  })

  result(null)

  expect(await readLatestAtsSelection(id)).toEqual({
    resume: null,
    report: null,
  })

  result([{ id: 2 }])
  expect(await ats.getAtsFromUserId(id)).toEqual([{ id: 2 }])
  result({ id: 2 })
  expect(await ats.getAtsReport(2)).toEqual({ id: 2 })
})

it('零分和空报告得分不混淆', async () => {
  for (const overall_score of [0, null]) {
    result({ id: 2, summary: { overall_score } })

    expect((await ats.getAtsReport(2)).summary?.overall_score).toBe(
      overall_score,
    )
  }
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

  const report = { id: 2, user_id: 'owner', resume_id: id }

  result({ id: 'name', isDone: true })

  await expect(
    ats.setChecklistProgress(report, 'name', true),
  ).resolves.toMatchObject({ id: 'name', isDone: true })

  expect(db.rpc).toHaveBeenLastCalledWith('set_ats_checklist_progress', {
    p_report: 2,
    p_resume: id,
    p_item: 'name',
    p_done: true,
  })

  result(null)

  await expect(ats.setChecklistProgress(report, 'name', false)).rejects.toThrow(
    '未确认',
  )

  expect(notify.mock.calls).toEqual([['owner', 'ats', 'trend']])
})
