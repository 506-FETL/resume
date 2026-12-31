// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import type { ResumeCheckIssue } from '@/modules/optimization/domain/checks/types'
import { usePreparationUiStore } from '../../preparation-store'
import { useResumeCheckStore as checks } from '../../store/checks'
import { useResumeReviewStore } from '../../review-store'
import {
  applyCheckSuggestion,
  cancelProofreading,
  keepCheckIssue,
  runProofreading,
  undoCheckSuggestion,
} from '../check-actions'

const api = vi.hoisted(() => ({
  proofread: vi.fn(),
  persist: vi.fn(),
  patch: vi.fn(),
  snapshot: vi.fn(),
  updateForm: vi.fn(),
  documentChangeRevision: 0,
  signature: vi.fn(),
}))

vi.mock('@/modules/optimization/flows/proofread', () => ({
  proofreadResume: api.proofread,
}))

vi.mock('@/modules/optimization/adapters/preparation/storage', () => ({
  updatePreparation: api.persist,
}))

vi.mock('@/modules/optimization/adapters/checks/targets', () => ({
  checkIssueSignature: api.signature,
  createCheckPatch: api.patch,
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: {
    getState: () => ({
      isInitialized: true,
      currentResumeId: 'r',
      documentSessionId: 1,
      documentChangeRevision: api.documentChangeRevision,
      getPersistedSnapshot: api.snapshot,
      updateForm: api.updateForm,
    }),
  },
}))

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))

const issue: ResumeCheckIssue = {
  id: 'one',
  section: 'basics',
  source: 'ai',
  signature: 'current',
  kind: 'spelling',
  title: '名称',
  severity: 'warning',
  detail: '检查',
  resolved: false,
  targets: [{ section: 'basics', path: 'name', quote: '原文' }],
}

const before = { name: '原文' }
const after = { name: '建议' }
const state = checks.getState

beforeEach(() => {
  vi.resetAllMocks()
  state().reset(1, 'r', 'owner')
  api.documentChangeRevision = 0
  checks.setState({ issues: [issue] })
  api.snapshot.mockReturnValue({ basics: before })
  api.patch.mockReturnValue([{ section: 'basics', before, after }])
  api.signature.mockReturnValue('current')
})

afterEach(() => {
  cancelProofreading()
  useResumeReviewStore.getState().setActive(false)
  usePreparationUiStore.getState().clearEditRequest()
})

test('校对共用运行状态，输入改变后旧建议过期，重试采纳新结果', async () => {
  api.proofread
    .mockImplementationOnce(async () => {
      api.documentChangeRevision++
      api.snapshot.mockReturnValue({ basics: after })

      return [issue]
    })
    .mockResolvedValue([issue])

  const pending = runProofreading()

  expect(state().proofreadStatus).toBe('running')
  await runProofreading()
  await pending
  expect(api.proofread).toHaveBeenCalledOnce()

  expect(state()).toMatchObject({
    proofreadStatus: 'stale',
    proofreadIssues: [],
  })

  await runProofreading()

  expect(state()).toMatchObject({
    proofreadStatus: 'ready',
    proofreadIssues: [issue],
  })
})

test('网络失败后可重试，取消时中止请求并忽略迟到结果', async () => {
  api.proofread
    .mockRejectedValueOnce(Error('超时'))
    .mockImplementationOnce(async (_data, controller: AbortController) => {
      cancelProofreading('stale')
      expect(controller.signal.aborted).toBe(true)

      return [issue]
    })

  await runProofreading()

  expect(state()).toMatchObject({
    proofreadStatus: 'error',
    proofreadError: '超时',
  })

  await runProofreading()

  expect(state()).toMatchObject({
    proofreadStatus: 'stale',
    proofreadIssues: [],
  })
})

test('确认保留、恢复和失败都释放忙碌状态并保留其他记录', async () => {
  let record = { resolutions: { other: { signature: 'old' } } }

  api.persist.mockImplementation(async (_id, _owner, update) => {
    record = update(record)
  })

  await keepCheckIssue(issue, true)

  expect(record.resolutions).toMatchObject({
    one: { signature: 'current' },
    other: { signature: 'old' },
  })

  await keepCheckIssue(issue, false)
  expect(record.resolutions).toEqual({ other: { signature: 'old' } })
  api.persist.mockRejectedValueOnce(Error('存储失败'))
  await keepCheckIssue(issue, true)
  expect(state().busy).toBe(false)
  expect(toast.error).toHaveBeenCalledWith('存储失败')
  api.signature.mockReturnValue('new')
  await keepCheckIssue(issue, true)
  expect(api.persist).toHaveBeenCalledTimes(3)
})

test('采用后仅在原建议仍匹配时撤销，保留后续手动编辑', () => {
  applyCheckSuggestion(issue)
  expect(api.updateForm).toHaveBeenCalledWith('basics', after)
  expect(state().canUndo).toBe(true)
  api.snapshot.mockReturnValue({ basics: after })
  undoCheckSuggestion()
  expect(api.updateForm).toHaveBeenLastCalledWith('basics', before)
  expect(state().canUndo).toBe(false)
  applyCheckSuggestion(issue)
  api.snapshot.mockReturnValue({ basics: { name: '手改' } })
  undoCheckSuggestion()
  expect(api.updateForm).toHaveBeenCalledTimes(3)
  expect(state().canUndo).toBe(false)
})

test('历史审阅和过期建议不写入，无法自动修复时定位到对应字段', () => {
  useResumeReviewStore.getState().setActive(true)
  applyCheckSuggestion(issue)
  useResumeReviewStore.getState().setActive(false)
  api.signature.mockReturnValueOnce('changed')
  applyCheckSuggestion(issue)
  expect(api.patch).not.toHaveBeenCalled()
  api.patch.mockReturnValue([])
  state().requestChecks('all')
  applyCheckSuggestion(issue)
  expect(state()).toMatchObject({ tab: 'edit', selectedIssueId: 'one' })

  expect(usePreparationUiStore.getState().editRequest).toMatchObject({
    resumeId: 'r',
    target: issue.targets[0],
  })

  expect(api.updateForm).not.toHaveBeenCalled()
})
