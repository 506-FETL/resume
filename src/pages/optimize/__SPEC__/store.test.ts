// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { onlineManager } from '@tanstack/react-query'
import useUserStore from '@/modules/identity/store'
import useAtsStore from '../store'
import { useReviewSource } from '../hooks/use-review-source'
import { renderHook, waitFor, act, cleanup } from '@testing-library/react'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { findResumeOption, resumeOptionQuery } from '../store/resume-options'
import { useResumeManager } from '../components/header/use-resume-manager'
import { resume, report } from './fixture'

const api = vi.hoisted(() => ({
  latest: vi.fn(),
  get: vi.fn(),
  load: vi.fn(),
  list: vi.fn(),
  scores: vi.fn(),
  label: vi.fn(),
  analyze: vi.fn(),
  check: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}))

vi.mock('@/modules/identity/store', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'reader' },
    accountRevision: 0,
    authStatus: 'authenticated',
  })),
}))

vi.mock('@/modules/optimization/adapters/reports-service', () => ({
  readLatestAtsSelection: api.latest,
  getAtsReport: api.get,
  setChecklistProgress: api.check,
}))

vi.mock('../store/picker-queries', () => ({
  readSelectedResumeOption: api.label,
  readAtsResumePage: api.list,
  readMissingOptionScores: api.scores,
}))

vi.mock('../store/analyze-resume', () => ({ analyzeResume: api.analyze }))

vi.mock('../utils/resume-data', () => ({
  fetchResumeDataForAnalysis: api.load,
}))

vi.mock('sonner', () => ({ toast: { error: api.error, success: api.success } }))

const state = useAtsStore.getState

function account(id?: string) {
  useUserStore.setState({
    accountRevision: useUserStore.getState().accountRevision + 1,
    currentUser: id
      ? { ...useUserStore.getInitialState().currentUser!, id }
      : null,
  })
}

function select() {
  useAtsStore.setState({
    selectedResumeId: 'resume',
    selectedResumeType: 'online',
    loading: false,
  })
}

const label = {
  resume_id: 'resume',
  display_name: '产品研发',
  updated_at: '2026-02-03',
  created_at: '2026-01-01',
}

afterEach(() => {
  cleanup()
  onlineManager.setOnline(true)
  account('reader')
  state().resetReports()
  state().resetResumeOptions()
  state().resetToolContext()
  useAtsStore.setState(useAtsStore.getInitialState())
  vi.resetAllMocks()
})

it('断网仍可读取本地简历列表、选中项和正文', async () => {
  onlineManager.setOnline(false)

  const local = { ...label, resume_id: 'local-resume' }

  api.list.mockResolvedValueOnce({ items: [local], hasMore: false })
  api.label.mockResolvedValueOnce(local)
  api.load.mockResolvedValueOnce(resume)

  useAtsStore.setState({
    selectedResumeId: local.resume_id,
    selectedResumeType: 'offline',
  })

  const detail = state().loadSelectedResumeOption(
    local.resume_id,
    'offline',
    'reader',
  )

  const list = client.fetchInfiniteQuery(resumeOptionQuery('offline'))

  expect(api.list).toHaveBeenCalledOnce()
  expect(api.label).toHaveBeenCalledOnce()
  await Promise.all([detail, list])
  expect(findResumeOption(local.resume_id, 'offline')).toMatchObject(local)

  const view = renderHook(() => useReviewSource())

  await waitFor(() => expect(view.result.current.context?.resume).toBe(resume))
  expect(api.load).toHaveBeenCalledWith(local.resume_id, true)
})

it('未选择目标或未登录不会发起检测或读取简历', async () => {
  await expect(state().reloadToolContext()).rejects.toThrow('请先在上方选择')

  await state().startAnalysis()
  expect(api.error).toHaveBeenCalledWith('请先选择一份简历')
  account()
  select()
  await state().startAnalysis()
  expect(api.error).toHaveBeenCalledWith('请先登录，再开始检测')
  expect(api.analyze).not.toHaveBeenCalled()
  expect(api.load).not.toHaveBeenCalled()
})

it('相同版本复用读取，报告变动只刷新上下文，切换账号丢弃未完成请求和草稿', async () => {
  select()
  api.load.mockResolvedValueOnce(resume)

  useAtsStore.setState({ selectedResumeOption: label })

  const first = renderHook(() => useReviewSource())
  const duplicate = renderHook(() => useReviewSource())

  await waitFor(() =>
    expect(first.result.current.context).toMatchObject({
      resumeId: 'resume',
      atsConfig: null,
    }),
  )

  expect(duplicate.result.current.context?.resume).toBe(resume)
  act(() => state().acceptReport(report()))
  expect(first.result.current.context?.atsConfig?.id).toBe(1)
  expect(first.result.current.context?.resume).toBe(resume)
  expect(api.load).toHaveBeenCalledOnce()

  let resolve!: (value: typeof resume) => void

  api.load.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done
    }),
  )

  state().setWritingDraft('first', { before: '甲', after: '乙' })

  act(() =>
    useAtsStore.setState({
      selectedResumeOption: { ...label, updated_at: 'v2' },
    }),
  )

  await waitFor(() => expect(api.load).toHaveBeenCalledTimes(2))

  act(() => {
    account('other')
    account('reader')
    resolve(resume)
  })

  expect(first.result.current.context).toBeNull()
  expect(state().getAdvancedToolResumeContext()).toBeNull()

  expect(state()).toMatchObject({
    selectedResumeId: null,
    writingDrafts: {},
    currentAtsConfig: null,
  })
})

it('报告首读失败后可重取，强制刷新期间保留同一份旧报告', async () => {
  api.latest
    .mockRejectedValueOnce(new Error('暂时离线'))
    .mockResolvedValueOnce({ resume: label, report: report() })
    .mockResolvedValueOnce({ resume: label, report: report(2) })

  await state().init(false, 'resume')
  expect(state().loadError).toBe('暂时离线')
  await state().reloadCurrentReport()
  expect(state().currentAtsConfig?.id).toBe(1)

  const task = state().init(true)

  expect(state().currentAtsConfig?.id).toBe(1)
  expect(state().loading).toBe(true)
  await task
  expect(state().currentAtsConfig?.id).toBe(2)
  expect(state().loadError).toBeNull()
})

it('选择离线简历先读名称，在线候选提供更新的报告时按报告编号读取并同步分数', async () => {
  api.label.mockResolvedValueOnce({ ...label, resume_id: 'local-1' })
  await state().setSelectedResume('local-1', 'offline')
  expect(api.label).toHaveBeenCalledWith('local-1', 'offline', 'reader')
  expect(state().selectedResumeOption?.resume_id).toBe('local-1')
  select()

  api.list.mockResolvedValueOnce({
    items: [{ ...label, report: { id: 3, overall_score: 50 } }],
    hasMore: false,
  })

  api.get.mockResolvedValueOnce(report(3))
  api.list.mockResolvedValueOnce({ items: [], hasMore: false })

  const { result } = renderHook(() => useResumeManager())

  act(() => result.current.setOpen(true))
  await waitFor(() => expect(state().currentAtsConfig?.id).toBe(3))
  expect(api.get).toHaveBeenCalledWith(3)
  await state().loadSelectedResumeOption('resume', 'online', 'reader')
  expect(api.label).toHaveBeenCalledOnce()

  state().acceptReport({
    ...report(3),
    summary: { ...report().summary, overall_score: 86 },
  })

  expect(findResumeOption('resume', 'online')?.report?.overall_score).toBe(86)
})

it('仅补读未确定的分数，每批十份，已知未检测的记录不重查', async () => {
  const items = Array.from({ length: 12 }, (_, i) => ({
    ...label,
    resume_id: String(i),
    report: i === 0 ? null : undefined,
  }))

  api.list.mockResolvedValueOnce({ items, hasMore: false })

  api.scores
    .mockResolvedValueOnce(new Map([['1', { id: 1, overall_score: 80 }]]))
    .mockResolvedValueOnce(new Map())

  await client.fetchInfiniteQuery(resumeOptionQuery('online', 'reader'))

  const retry = state().retryOptionScores('reader')

  await state().retryOptionScores('reader')
  await retry
  expect(api.scores).toHaveBeenCalledTimes(2)

  expect(api.scores).toHaveBeenNthCalledWith(
    1,
    'reader',
    items.slice(1, 11).map((item) => item.resume_id),
  )

  expect(api.scores).toHaveBeenLastCalledWith('reader', ['11'])

  expect(findResumeOption('1', 'online')?.report?.overall_score).toBe(80)

  expect(findResumeOption('11', 'online')?.report).toBeNull()
})

it('检测中重复点击只提交一次，收起后成功仍有反馈', async () => {
  select()

  api.analyze.mockImplementationOnce(async ({ progress }) => {
    progress('saving')
    state().setAnalysisOpen(false)

    return report(8)
  })

  await Promise.all([state().startAnalysis(), state().startAnalysis()])
  expect(api.analyze).toHaveBeenCalledOnce()

  expect(state().analysisState).toMatchObject({
    status: 'complete',
    reportId: 8,
  })

  expect(api.success).toHaveBeenCalledWith('检测报告已保存')
})

it('切换简历后原检测完成不会覆盖当前报告', async () => {
  select()

  api.analyze.mockImplementationOnce(async () => {
    useAtsStore.setState({ selectedResumeId: 'second' })

    return report(5)
  })

  await state().startAnalysis()
  expect(state().currentAtsConfig).toBeNull()
  expect(api.success).toHaveBeenCalledWith('另一份简历的检测报告已保存')
})

it('报告写入失败不暴露底层异常，清单提交失败保留原值并解除忙碌', async () => {
  select()

  api.analyze.mockImplementationOnce(async ({ progress }) => {
    progress('saving')

    throw new Error('{"error":"storage"}')
  })

  await state().startAnalysis()

  expect(state().analysisState).toMatchObject({
    status: 'idle',
    failedStep: 'saving',
  })

  expect(state().analysisError).toBe('报告未能保存，请稍后重试。')
  state().acceptReport(report())
  api.check.mockRejectedValueOnce(new Error('离线'))

  const pending = state().setChecklistItem('name', true)

  expect(state().currentAtsConfig?.fixChecklist[0].isDone).toBe(false)
  expect(state().pendingChecklist.size).toBe(1)
  await pending
  expect(state().pendingChecklist.size).toBe(0)
  expect(state().currentAtsConfig?.fixChecklist[0].isDone).toBe(false)
  expect(api.error).toHaveBeenCalledWith('离线')
})

it('清单重复点击只发一次，原报告的迟到回执不覆盖新报告', async () => {
  select()
  state().acceptReport(report(1))

  let complete!: (row: unknown) => void

  api.check.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve
      }),
  )

  const pending = state().setChecklistItem('name', true)

  await state().setChecklistItem('name', true)

  expect(api.check).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ id: 1, user_id: 'reader', resume_id: 'resume' }),
    'name',
    true,
  )

  state().acceptReport(report(2))
  complete({ ...report().fixChecklist[0], isDone: true })
  await pending
  expect(state().currentAtsConfig?.id).toBe(2)
  expect(state().currentAtsConfig?.fixChecklist[0].isDone).toBe(false)
  expect(state().pendingChecklist.size).toBe(0)
  api.check.mockResolvedValueOnce({ ...report().fixChecklist[0], isDone: true })
  await state().setChecklistItem('name', true)
  expect(state().currentAtsConfig?.fixChecklist[0].isDone).toBe(true)
})

it('刷新报告未完成时清单写入成功，旧读取不能回滚已保存的进度', async () => {
  select()
  state().acceptReport(report(1))

  let deliver!: (answer: unknown) => void

  api.latest.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        deliver = resolve
      }),
  )

  const loading = state().reloadCurrentReport()

  api.check.mockResolvedValueOnce({ ...report().fixChecklist[0], isDone: true })
  await state().setChecklistItem('name', true)
  deliver({ report: report(1), resume: label })
  await loading
  expect(state().loading).toBe(false)
  expect(state().currentAtsConfig?.fixChecklist[0].isDone).toBe(true)
})
