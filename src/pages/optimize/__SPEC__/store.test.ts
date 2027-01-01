// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { onlineManager } from '@tanstack/react-query'
import { QuotaExceededError } from '@/modules/model/contracts/quota'
import useUserStore from '@/modules/identity/store'
import useAtsStore, { useAtsReport } from '../store'
import { useReviewSource } from '../hooks/use-review-source'
import { renderHook, waitFor, act, cleanup } from '@testing-library/react'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  retryOptionScores,
  findResumeOption,
  resumeOptionQuery,
} from '../store/resume-options'
import { useResumeManager } from '../components/header/use-resume-manager'
import { resume, report } from './fixture'
import { buildAtsAssessmentInput } from '@/modules/optimization/domain/ats'

const api = vi.hoisted(() => ({
  latest: vi.fn(),
  get: vi.fn(),
  load: vi.fn(),
  list: vi.fn(),
  scores: vi.fn(),
  label: vi.fn(),
  analyze: vi.fn(),
  savedReport: vi.fn(),
  saveReport: vi.fn(),
  check: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}))

vi.mock('@/modules/identity/store', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'reader' },
    authStatus: 'authenticated',
  })),
}))

vi.mock('@/modules/optimization/adapters/reports-service', () => ({
  findSavedAtsReport: api.savedReport,
  createAtsConfig: api.saveReport,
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
    currentUser: id
      ? { ...useUserStore.getInitialState().currentUser!, id }
      : null,
  })
}

function select() {
  useAtsStore.setState({
    selectedResumeId: 'resume',
    selectedResumeType: 'online',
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
  client.clear()
  onlineManager.setOnline(true)
  account('reader')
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

  const detail = client.fetchQuery(state().reportQuery())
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

it('相同版本复用读取，报告更新只刷新上下文，切换简历后旧结果不覆盖新简历', async () => {
  select()
  api.load.mockResolvedValueOnce(resume)

  client.setQueryData(state().reportQuery().queryKey, {
    resume: label,
    report: null,
  })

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

  await waitFor(() =>
    expect(first.result.current.context?.atsConfig?.id).toBe(1),
  )

  expect(first.result.current.context?.resume).toBe(resume)
  expect(api.load).toHaveBeenCalledOnce()

  let resolve!: (value: typeof resume) => void

  api.load.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done
    }),
  )

  state().setWritingDraft('first', { before: '甲', after: '乙' })

  act(() => {
    state().invalidateToolContext('resume')
  })

  await waitFor(() => expect(api.load).toHaveBeenCalledTimes(2))

  act(() => {
    state().selectReport({
      resume: { ...label, resume_id: 'other' },
      report: null,
    })

    resolve(resume)
  })

  expect(first.result.current.context).toBeNull()
  expect(state().getAdvancedToolResumeContext()).toBeNull()

  expect(state()).toMatchObject({
    selectedResumeId: 'other',
  })
})

it('报告首读失败后可重取，强制刷新期间保留同一份旧报告', async () => {
  api.latest
    .mockRejectedValueOnce(new Error('暂时离线'))
    .mockResolvedValueOnce({ resume: label, report: report() })
    .mockResolvedValueOnce({ resume: label, report: report(2) })

  select()

  const { result } = renderHook(() => useAtsReport())

  await waitFor(() => expect(result.current.error).toBe('暂时离线'))

  await act(async () => {
    await result.current.retry()
  })

  await waitFor(() => expect(result.current.report?.id).toBe(1))

  const task = result.current.retry()

  expect(result.current.report?.id).toBe(1)

  expect(client.isFetching({ queryKey: state().reportQuery().queryKey })).toBe(
    1,
  )

  await task
  await waitFor(() => expect(result.current.report?.id).toBe(2))
  expect(result.current.error).toBeNull()
})

it('选择离线简历先读名称，在线候选提供更新的报告时按报告编号读取并同步分数', async () => {
  api.label.mockResolvedValueOnce({ ...label, resume_id: 'local-1' })
  state().setSelectedResume('local-1', 'offline')
  await client.fetchQuery(state().reportQuery())
  expect(api.label).toHaveBeenCalledWith('local-1', 'offline', 'reader')
  expect(state().selection()?.resume?.resume_id).toBe('local-1')
  select()
  state().selectReport({ resume: label, report: null })

  api.list.mockResolvedValueOnce({
    items: [{ ...label, report: { id: 3, overall_score: 50 } }],
    hasMore: false,
  })

  api.get.mockResolvedValueOnce(report(3))
  api.list.mockResolvedValueOnce({ items: [], hasMore: false })

  const { result } = renderHook(() => useResumeManager())

  act(() => result.current.setOpen(true))
  await waitFor(() => expect(state().selection()?.report?.id).toBe(3))
  expect(api.get).toHaveBeenCalledWith(3)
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

  const retry = retryOptionScores('reader')

  await retryOptionScores('reader')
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

it('上传失败后只对同账号同一版原稿重用目标编号', async () => {
  state().setSelectedResume('local-a', 'offline')

  const targets: string[] = []
  let revision = 'a'

  api.analyze.mockImplementation(({ uploadId }) => {
    targets.push(uploadId(revision))

    throw new Error('断网')
  })

  await state().startAnalysis()
  await state().startAnalysis()
  revision = 'b'
  await state().startAnalysis()
  account('other')
  await state().startAnalysis()
  expect(targets).toHaveLength(4)
  expect(targets[1]).toBe(targets[0])
  expect(new Set(targets).size).toBe(3)
})

it('切换简历后原检测完成不会覆盖当前报告', async () => {
  select()

  api.analyze.mockImplementationOnce(async () => {
    useAtsStore.setState({ selectedResumeId: 'second' })

    return report(5)
  })

  await state().startAnalysis()
  expect(state().selection()?.report).toBeUndefined()
  expect(api.success).toHaveBeenCalledWith('另一份简历的检测报告已保存')
})

it('检测只展示已知的额度提示，不按关键字透传异常内容', async () => {
  select()

  const quota = new QuotaExceededError()

  api.analyze
    .mockRejectedValueOnce(quota)
    .mockRejectedValueOnce(new Error('网络异常，原文片段：求职意向'))

  await state().startAnalysis()
  expect(state().analysisState.error).toBe(quota.message)
  await state().startAnalysis()
  expect(state().analysisState.error).toContain('无法读取简历')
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

  expect(state().analysisState.error).toContain('报告保存结果未确认')
  state().acceptReport(report())
  api.check.mockRejectedValueOnce(new Error('离线'))

  const pending = state().setChecklistItem('name', true)

  expect(state().selection()?.report?.fixChecklist[0].isDone).toBe(false)
  expect(state().pendingChecklist.size).toBe(1)
  await pending
  expect(state().pendingChecklist.size).toBe(0)
  expect(state().selection()?.report?.fixChecklist[0].isDone).toBe(false)
  expect(api.error).toHaveBeenCalledWith('离线')
})

it('只重试保存时不允许切号、换稿或缺少待保存报告后重新调用模型', async () => {
  select()
  await state().startAnalysis('save')
  expect(api.analyze).not.toHaveBeenCalled()

  api.analyze.mockImplementationOnce(async ({ progress }) => {
    progress('saving', { owner: 'reader', payload: { resume_id: 'resume' } })

    throw new Error('离线')
  })

  await state().startAnalysis()
  state().setSelectedResume('second', 'online')
  state().setSelectedResume('resume', 'online')
  expect(state().analysisState.error).toContain('不再扣费')
  account('other')
  await state().startAnalysis('save')
  account('reader')
  useAtsStore.setState({ selectedResumeId: 'other' })
  await state().startAnalysis('save')
  expect(api.analyze).toHaveBeenCalledOnce()
})

it('重试保存前核实报告和原稿，已经保存或正文已变时不再写入', async () => {
  const { analyzeResume } = await vi.importActual<
    typeof import('../store/analyze-resume')
  >('../store/analyze-resume')

  const original = report()

  const payload = {
    ...original,
    meta: { ...original.meta, requestId: 'request' },
  }

  const pending = {
    owner: 'reader',
    assessment: buildAtsAssessmentInput(resume),
    payload,
  }

  select()
  api.analyze.mockImplementation(analyzeResume)
  api.savedReport.mockResolvedValueOnce(original)
  useAtsStore.setState({ analysisState: { status: 'idle', pending } })
  await state().startAnalysis('save')
  expect(api.savedReport).toHaveBeenCalledWith('resume', 'request')
  expect(api.load).not.toHaveBeenCalled()
  expect(state().analysisState.reportId).toBe(original.id)
  expect(state().analysisState.pending).toBeUndefined()

  api.savedReport.mockResolvedValueOnce(null)

  api.load.mockResolvedValueOnce({
    ...resume,
    basics: { ...resume.basics, name: '新名字' },
  })

  useAtsStore.setState({ analysisState: { status: 'idle', pending } })
  await state().startAnalysis('save')
  expect(state().analysisState.error).toContain('简历内容已变化')
  expect(state().analysisState.pending).toBeUndefined()
  expect(api.saveReport).not.toHaveBeenCalled()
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
  expect(state().selection()?.report?.id).toBe(2)
  expect(state().selection()?.report?.fixChecklist[0].isDone).toBe(false)
  expect(state().pendingChecklist.size).toBe(0)
  api.check.mockResolvedValueOnce({ ...report().fixChecklist[0], isDone: true })
  await state().setChecklistItem('name', true)
  expect(state().selection()?.report?.fixChecklist[0].isDone).toBe(true)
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

  const loading = client.prefetchQuery({
    ...state().reportQuery(),
    staleTime: 0,
  })

  api.check.mockResolvedValueOnce({ ...report().fixChecklist[0], isDone: true })
  await state().setChecklistItem('name', true)
  deliver({ report: report(1), resume: label })
  await loading
  expect(client.isFetching()).toBe(0)
  expect(state().selection()?.report?.fixChecklist[0].isDone).toBe(true)
})
