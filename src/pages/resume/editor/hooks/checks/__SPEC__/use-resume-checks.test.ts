// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import * as contentCheck from '@/modules/optimization/application/content-check'
import type { ResumeCheckIssue } from '@/modules/optimization/domain/checks/types'
import type { PreparationRecord } from '@/modules/optimization/domain/preparation/types'
import { DEFAULT_BASICS } from '@/modules/resume/contracts/schema/form/identity/basic'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { useResumeCheckStore as checks } from '../../../store/checks'
import { useResumeReviewStore as review } from '../../../review-store'
import { runProofreading } from '../../../utils/check-actions'
import { useResumeChecks } from '../use-resume-checks'

const io = vi.hoisted(() => ({
  form: {
    isInitialized: true,
    currentResumeId: 'r',
    documentSessionId: 1,
    documentChangeRevision: 0,
    getPersistedSnapshot: vi.fn(),
  },
  auth: { currentUser: { id: 'owner' } },
  preparation: {
    error: null as string | null,
    loading: false,
    retry: vi.fn(),
    record: null as PreparationRecord | null,
  },
  derived: { error: null, loading: false, retry: vi.fn(), metadata: null },
  proofread: vi.fn(),
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: Object.assign(
    (select: (form: typeof io.form) => unknown) => select(io.form),
    { getState: () => io.form },
  ),
}))

vi.mock('@/modules/identity/store', () => ({
  default: Object.assign(
    (select: (auth: typeof io.auth) => unknown) => select(io.auth),
    { getState: () => io.auth },
  ),
}))

vi.mock('@/modules/optimization/flows/preparation/hooks', () => ({
  usePreparationRecord: () => io.preparation,
  useDerivedMetadata: () => io.derived,
}))

vi.mock('@/modules/optimization/flows/proofread', () => ({
  proofreadResume: io.proofread,
}))

vi.mock('@/modules/optimization/adapters/preparation/storage', () => ({
  updatePreparation: vi.fn(),
}))

function snapshot(phone: string) {
  return buildResumeSnapshot({
    templateBinding: {
      source: 'official',
      templateId: 'default',
      templateVersion: 3,
    },
    basics: { ...DEFAULT_BASICS, name: '李明', phone, email: '' },
  })
}

const aiIssue: ResumeCheckIssue = {
  id: 'ai:name',
  source: 'ai',
  section: 'basics',
  kind: 'spelling',
  severity: 'warning',
  signature: 'name-v1',
  title: '核对姓名',
  detail: '核对错别字',
  resolved: false,
  targets: [{ section: 'basics', path: '/name', quote: '李明' }],
}

const layout: ResumeCheckIssue = {
  ...aiIssue,
  id: 'layout:overflow',
  source: 'layout',
  kind: 'layout',
  signature: 'layout-v2',
}

const state = checks.getState

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  io.form.currentResumeId = 'r'
  io.form.documentChangeRevision = 0
  io.form.getPersistedSnapshot.mockReturnValue(snapshot('123'))
  io.preparation.error = null
  io.preparation.record = null
  io.auth.currentUser.id = 'owner'
  checks.setState(checks.getInitialState())
  review.getState().setActive(false)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

test('本地规则已有相同目标时去重校对提示，按快照合并排版结果，保留决定必须匹配当前签名', async () => {
  io.preparation.record = {
    evidence: [],
    resolutions: {
      [aiIssue.id]: { signature: aiIssue.signature, reason: '姓名已核实' },
      [layout.id]: { signature: 'layout-v1', reason: '仅适用于旧排版' },
    },
  }

  const check = vi.spyOn(contentCheck, 'checkResume')

  renderHook(useResumeChecks)

  const signature = state().snapshotRevision
  const phone = state().issues.find((issue) => issue.id === 'contact:phone')!

  expect(phone.source).toBe('rule')

  io.proofread.mockResolvedValue([
    { ...aiIssue, id: 'ai:phone', targets: phone.targets },
    aiIssue,
  ])

  await act(runProofreading)

  act(() => checks.setState({ layoutIssues: [layout], layoutRevision: -1 }))

  expect(state().issues.filter((issue) => issue.source === 'ai')).toEqual([
    { ...aiIssue, resolved: true },
  ])

  expect(state().issues).toContainEqual(phone)
  expect(state().issues).not.toContainEqual(layout)
  act(() => checks.setState({ layoutRevision: signature }))
  expect(state().issues).toContainEqual(layout)
  expect(check).toHaveBeenCalledOnce()
})

test('输入和停笔后都只比较文档修订号，不序列化整份简历', () => {
  const { rerender } = renderHook(useResumeChecks)
  const intermediate = snapshot('1234')
  const final = snapshot('1234567')
  const stringify = vi.spyOn(JSON, 'stringify')

  io.form.documentChangeRevision++
  io.form.getPersistedSnapshot.mockReturnValue(intermediate)
  rerender()
  io.form.documentChangeRevision++
  io.form.getPersistedSnapshot.mockReturnValue(final)
  rerender()

  expect(
    stringify.mock.calls.filter(([value]) => value === intermediate),
  ).toHaveLength(0)

  expect(
    stringify.mock.calls.filter(([value]) => value === final),
  ).toHaveLength(0)

  act(() => {
    vi.advanceTimersByTime(250)
  })

  act(() => checks.setState({ layoutIssues: [layout] }))

  expect(
    stringify.mock.calls.filter(([value]) => value === final),
  ).toHaveLength(0)
})

test('连续修改时立即标记校对过期，停笔后只检查最终正文，不沿用旧排版和校对', async () => {
  const check = vi.spyOn(contentCheck, 'checkResume')
  const { rerender } = renderHook(useResumeChecks)

  io.proofread.mockResolvedValue([aiIssue])
  await act(runProofreading)

  act(() =>
    checks.setState({
      layoutIssues: [layout],
      layoutRevision: state().snapshotRevision,
    }),
  )

  expect(state().issues).toEqual(expect.arrayContaining([aiIssue, layout]))

  io.form.documentChangeRevision++
  io.form.getPersistedSnapshot.mockReturnValue(snapshot('123456'))
  rerender()
  expect(state().proofreadStatus).toBe('stale')

  act(() => {
    vi.advanceTimersByTime(200)
  })

  const final = snapshot('13800138000')

  io.form.documentChangeRevision++
  io.form.getPersistedSnapshot.mockReturnValue(final)
  rerender()

  act(() => {
    vi.advanceTimersByTime(200)
  })

  expect(check).toHaveBeenCalledOnce()

  act(() => {
    vi.advanceTimersByTime(50)
  })

  expect(check).toHaveBeenCalledTimes(2)
  expect(state().snapshotRevision).toBe(2)
  expect(state().issues.map((issue) => issue.id)).not.toContain('contact:phone')
  expect(state().issues.every((issue) => issue.source === 'rule')).toBe(true)
})

test.each(['正文变化', '进入评审'] as const)(
  '%s 时取消在途校对，模型迟到的响应不写入检查结果',
  async (change) => {
    const { rerender } = renderHook(useResumeChecks)
    let finish!: () => void
    let started!: () => void

    const pending = new Promise<void>((resolve) => {
      started = resolve
    })

    io.proofread.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve([aiIssue])
          started()
        }),
    )

    let task!: Promise<void>

    await act(async () => {
      task = runProofreading()
      await pending
    })

    const controller = io.proofread.mock.calls[0][1] as AbortController

    expect(controller.signal.aborted).toBe(false)

    if (change === '正文变化') {
      io.form.documentChangeRevision++
      io.form.getPersistedSnapshot.mockReturnValue(snapshot('1234'))
      rerender()
    } else act(() => review.getState().setActive(true))

    expect(controller.signal.aborted).toBe(true)

    await act(async () => {
      finish()
      await task
    })

    expect(state().proofreadStatus).toBe(
      change === '正文变化' ? 'stale' : 'idle',
    )

    expect(state().proofreadIssues).toEqual([])
  },
)

test('来源读取与本地规则失败分别报告，主动重试恢复后重新生成检查项', () => {
  io.preparation.error = '读取失败'

  const check = vi
    .spyOn(contentCheck, 'checkResume')
    .mockImplementationOnce(() => {
      throw new Error('检查失败')
    })

  const { rerender } = renderHook(useResumeChecks)

  expect(state()).toMatchObject({
    sourceStatus: 'error',
    sourceError: '读取失败',
    ruleStatus: 'error',
    ruleError: '检查失败',
    issues: [],
  })

  io.preparation.error = null
  act(() => checks.setState({ revision: state().revision + 1 }))
  rerender()
  expect(io.preparation.retry).toHaveBeenCalledOnce()
  expect(io.derived.retry).toHaveBeenCalledOnce()
  expect(check).toHaveBeenCalledTimes(2)

  expect(state()).toMatchObject({
    sourceStatus: 'ready',
    sourceError: null,
    ruleStatus: 'ready',
    ruleError: null,
  })

  expect(state().issues.map((issue) => issue.id)).toContain('contact:phone')
})
