// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { addPreparationExample } from '../editor'

const state = vi.hoisted(() => ({
  currentUser: { id: 'owner' },
  accountRevision: 1,
  currentResumeId: 'resume',
  isInitialized: true,
  docHandle: {},
  reviewing: false,
  project_experience: { items: [] as { entryId: string }[] },
  updateForm: vi.fn(),
  save: vi.fn(),
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: { getState: () => state },
}))

vi.mock('@/modules/identity/store', () => ({
  default: { getState: () => state },
}))

vi.mock('@/modules/optimization/adapters/preparation/storage', () => ({
  updatePreparation: state.save,
}))

const add = () =>
  addPreparationExample({
    resumeId: 'resume',
    ownerId: 'owner',
    profile: 'career-change',
    isReviewing: () => state.reviewing,
  })

beforeEach(() => {
  vi.resetAllMocks()
  state.currentUser.id = 'owner'
  state.currentResumeId = 'resume'
  state.isInitialized = true
  state.reviewing = false
  state.project_experience.items = []
})

test('来源保存失败不追加，重试确认后从最新表单追加并返回编辑目标', async () => {
  const saved = deferred<void>()

  state.save
    .mockRejectedValueOnce(Error('保存失败'))
    .mockReturnValueOnce(saved.promise)

  await expect(add()).rejects.toThrow('保存失败')

  const request = add()

  expect(state.updateForm).not.toHaveBeenCalled()
  state.project_experience.items = [{ entryId: 'during-save' }]
  saved.resolve()

  await expect(request).resolves.toEqual({
    resumeId: 'resume',
    section: 'project_experience',
  })

  expect(state.updateForm).toHaveBeenCalledOnce()

  const previous = { id: 'old' }
  const { evidence } = state.save.mock.calls[1][2]({ evidence: [previous] })
  const [section, { items }] = state.updateForm.mock.calls[0]

  expect(section).toBe('project_experience')
  expect(items[0]).toEqual({ entryId: 'during-save' })
  expect(evidence[0]).toBe(previous)

  expect(evidence[1]).toMatchObject({
    section,
    kind: 'example',
    id: expect.stringContaining(items[1].entryId),
  })
})

test.each([
  [
    '切换账号',
    () => {
      state.currentUser.id = 'other'
    },
  ],
  [
    '切换账号后回到原账号',
    () => {
      state.accountRevision += 2
    },
  ],
  [
    '切换简历',
    () => {
      state.currentResumeId = 'other'
    },
  ],
  [
    '文档停止编辑',
    () => {
      state.isInitialized = false
    },
  ],
  [
    '重新打开同一简历',
    () => {
      state.docHandle = {}
    },
  ],
  [
    '开始评审',
    () => {
      state.reviewing = true
    },
  ],
] as const)(
  '保存来源期间%s，保留已保存来源，不写正文或发出编辑请求',
  async (_, interrupt) => {
    const saved = deferred<void>()

    state.save.mockReturnValueOnce(saved.promise)

    const request = add()

    interrupt()
    saved.resolve()

    await expect(request).resolves.toBeUndefined()
    expect(state.save).toHaveBeenCalledOnce()
    expect(state.updateForm).not.toHaveBeenCalled()
  },
)

test('已经进入评审时直接拒绝写入', async () => {
  state.reviewing = true

  await expect(add()).resolves.toBeUndefined()
  expect(state.save).not.toHaveBeenCalled()
  expect(state.updateForm).not.toHaveBeenCalled()
})
