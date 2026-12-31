import { useUserStore } from '@/modules/identity/store/account'
import { expect, it } from 'vitest'
import {
  db,
  reject,
  result,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import type { AtsEvaluationResult } from '@/modules/optimization/contracts/ats'
import {
  createAtsConfig,
  getAtsFromUserId,
  getAtsReport,
  readLatestAtsSelection,
  readMissingOptionScores,
} from '@/modules/optimization/adapters/reports-service'
import { readResumeReportOptions as readCloudAtsResumePage } from '../ats-projections'

const label = {
  resume_id: 'resume',
  display_name: '项目经理',
  updated_at: 'today',
}

const item = { ...label, created_at: 'yesterday' }
const score = { id: 42, overall_score: 0 }

// 顶层列必须覆盖完整报告契约。旧报告的可空字段和历史 JSON 仍原样返回。
const report = {
  id: 42,
  created_at: 'today',
  resume_id: 'resume',
  user_id: 'owner',
  version: '1.0',
  meta: null,
  readabilityIndex: { score: 5 },
  fixChecklist: [{ id: 'project', isDone: false }],
  summary: { overall_score: 0 },
  scores: null,
  findings: { high: [] },
  todo_items: ['补充项目案例'],
} satisfies Record<keyof AtsEvaluationResult, unknown>

const reportFields = Object.keys(report).join(',')

it('指定简历时只读本人简历和本人的最新一份报告，保留正文与零分', async () => {
  result({ ...label, reports: [report] })

  await expect(readLatestAtsSelection('resume')).resolves.toEqual({
    resume: label,
    report,
  })

  expect(db.from.mock.calls).toEqual([['resume_config']])

  expect(db.select).toHaveBeenCalledWith(
    `resume_id,display_name,updated_at,reports:ats!ats_resume_id_fkey(${reportFields})`,
  )

  expect(db.eq.mock.calls).toEqual([
    ['user_id', 'owner'],
    ['resume_id', 'resume'],
    ['reports.user_id', 'owner'],
  ])

  expect(db.order.mock.calls).toEqual([
    ['created_at', { ascending: false, referencedTable: 'reports' }],
    ['id', { ascending: false, referencedTable: 'reports' }],
  ])

  expect(db.limit).toHaveBeenCalledWith(1, { referencedTable: 'reports' })
})

it('未指定简历时从本人报告反查简历标签，关联简历也按归属过滤', async () => {
  result({ ...report, resume: label })

  await expect(readLatestAtsSelection(null)).resolves.toEqual({
    report,
    resume: label,
  })

  expect(db.from.mock.calls).toEqual([['ats']])

  expect(db.select).toHaveBeenCalledWith(
    `${reportFields},resume:resume_config!ats_resume_id_fkey(resume_id,display_name,updated_at)`,
  )

  expect(db.eq.mock.calls).toEqual([
    ['user_id', 'owner'],
    ['resume.user_id', 'owner'],
  ])

  expect(db.order.mock.calls).toEqual([
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ])

  expect(db.limit).toHaveBeenCalledWith(1)
  result(null)

  await expect(readLatestAtsSelection(null)).resolves.toEqual({
    resume: null,
    report: null,
  })
})

it('助手翻页时每页都按本人、目标和稳定顺序读取完整报告', async () => {
  const firstPage = Array.from({ length: 200 }, (_, i) => ({
    ...report,
    id: 242 - i,
  }))

  result(firstPage)
  result([report])

  await expect(getAtsFromUserId('resume')).resolves.toEqual([
    ...firstPage,
    report,
  ])

  expect(db.range.mock.calls).toEqual([
    [0, 199],
    [200, 399],
  ])

  expect(db.select.mock.calls).toEqual([[reportFields], [reportFields]])

  const filters = [
    ['user_id', 'owner'],
    ['resume_id', 'resume'],
  ]

  const order = [
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ]

  expect(db.eq.mock.calls).toEqual([...filters, ...filters])
  expect(db.order.mock.calls).toEqual([...order, ...order])
})

it('按编号打开和创建后读回使用同一组完整报告列', async () => {
  result(report)
  await expect(getAtsReport(42)).resolves.toEqual(report)

  expect(db.eq.mock.calls).toEqual([
    ['id', 42],
    ['user_id', 'owner'],
  ])

  result(report)

  await expect(createAtsConfig({ resume_id: 'resume' })).resolves.toEqual(
    report,
  )

  expect(db.select.mock.calls).toEqual([[reportFields], [reportFields]])
})

it('未登录不读报告，报告读取错误与非法编号均不能变成无报告', async () => {
  const { currentUser, setCurrentUser } = useUserStore.getState()

  setCurrentUser(null)
  await expect(readLatestAtsSelection(null)).rejects.toThrow('用户未登录')
  setCurrentUser(currentUser)
  expect(db.from).not.toHaveBeenCalled()

  for (const id of [null, 'resume']) {
    reject('读取失败')

    await expect(readLatestAtsSelection(id)).rejects.toMatchObject({
      message: '读取失败',
    })
  }

  result({ ...label, reports: [{ id: '错误' }] })
  await expect(readLatestAtsSelection('resume')).rejects.toThrow('编号')
})

it('选项分页只读分数和简历标签，用多取的一条判断下一页，区分无报告与零分', async () => {
  const second = { ...item, resume_id: 'next' }

  result([
    { ...item, reports: [score] },
    { ...second, reports: [] },
    { ...item, resume_id: 'extra' },
  ])

  await expect(readCloudAtsResumePage('owner', 10, 2)).resolves.toEqual({
    items: [
      { ...item, report: score },
      { ...second, report: null },
    ],
    hasMore: true,
  })

  expect(db.range.mock.calls).toEqual([[10, 12]])

  expect(db.select).toHaveBeenCalledWith(
    'resume_id,display_name,created_at,updated_at,reports:ats!ats_resume_id_fkey(id,overall_score:summary->overall_score)',
  )

  expect(db.eq.mock.calls).toEqual([
    ['user_id', 'owner'],
    ['reports.user_id', 'owner'],
  ])

  expect(db.limit).toHaveBeenCalledWith(1, { referencedTable: 'reports' })
})

it('联表失败只重试同一页，并保留待补查状态，重试仍失败时透传错误', async () => {
  reject('报告不可用')
  result([item])

  await expect(readCloudAtsResumePage('owner', 20, 10)).resolves.toStrictEqual({
    items: [{ ...item, report: undefined }],
    hasMore: false,
  })

  expect(db.range.mock.calls).toEqual([
    [20, 30],
    [20, 30],
  ])

  expect(db.select).toHaveBeenLastCalledWith(
    'resume_id,display_name,created_at,updated_at',
  )

  expect(db.eq).toHaveBeenLastCalledWith('user_id', 'owner')

  const row = { ...score, resume_id: 'resume' }

  result([row])

  expect(
    (await readMissingOptionScores('owner', ['resume'])).get('resume'),
  ).toEqual(row)

  expect(db.from).toHaveBeenLastCalledWith('latest_ats_reports')
  expect(db.in).toHaveBeenCalledWith('resume_id', ['resume'])
  reject('补查失败')

  await expect(
    readMissingOptionScores('owner', ['resume']),
  ).rejects.toMatchObject({ message: '补查失败' })

  reject('报告不可用')
  reject('简历不可用')

  await expect(readCloudAtsResumePage('owner', 20, 10)).rejects.toMatchObject({
    message: '简历不可用',
  })
})
