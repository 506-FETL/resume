// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import { usePreparationUiStore } from '../../../preparation-store'
import Preparation from '..'

const model = vi.hoisted(() => ({
  record: {
    profile: 'graduate',
    sourceText: '原始内容',
    sourceName: '文档',
    unassignedText: '其他',
    evidence: [],
  },
  error: '',
  ownerId: 'a',
  retry: vi.fn(),
  save: vi.fn(),
  currentUser: { id: 'a' },
  currentResumeId: 'r',
  isInitialized: true,
  work_experience: { items: [] },
  project_experience: { items: [{ entryId: 'existing' }] },
  updateForm: vi.fn(),
}))

vi.mock('@/modules/optimization/flows/preparation/hooks', () => ({
  usePreparationRecord: () => model,
}))

vi.mock('@/modules/optimization/adapters/preparation/storage', () => ({
  updatePreparation: model.save,
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: Object.assign(
    (select: (s: typeof model) => unknown) => select(model),
    { getState: () => model },
  ),
}))

vi.mock('@/modules/identity/store', () => ({
  default: { getState: () => model },
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

beforeEach(() => {
  vi.resetAllMocks()
  model.currentUser.id = 'a'
  model.error = ''
  model.record.profile = 'graduate'
  usePreparationUiStore.setState({ editRequest: null })
})

function open() {
  render(<Preparation />)
  fireEvent.click(screen.getByRole('button', { name: '填写建议' }))
}

const add = async () =>
  fireEvent.click(await screen.findByRole('button', { name: '添加并编辑' }))

test.each([
  ['graduate', 'project_experience', 'projectInfo'],
  ['experienced', 'work_experience', 'workInfo'],
])(
  '%s 先记示例来源，再追加到对应章节并在关窗后定位',
  async (profile, section, field) => {
    model.record.profile = profile
    open()
    await add()
    await waitFor(() => expect(model.updateForm).toHaveBeenCalledOnce())

    const [id, owner, apply] = model.save.mock.calls[0]

    expect([id, owner]).toEqual(['r', 'a'])

    const value = apply(model.record)

    expect(value.profile).toBe(profile)
    expect(value.evidence.length).toBeGreaterThan(0)

    const [key, body] = model.updateForm.mock.calls[0]

    expect(key).toBe(section)

    const item = body.items.at(-1)

    expect(item[field]).toBeTruthy()
    expect(JSON.stringify(value.evidence)).toContain(item.entryId)

    if (profile === 'graduate')
      expect(body.items[0]).toEqual({ entryId: 'existing' })

    await waitFor(() =>
      expect(usePreparationUiStore.getState().editRequest).toMatchObject({
        resumeId: 'r',
        section,
      }),
    )
  },
)

test('来源未保存不能写正文，重试时账户切换也不能把示例写给下一位用户', async () => {
  model.save
    .mockRejectedValueOnce(Error('空间不足'))
    .mockImplementationOnce(async () => {
      model.currentUser.id = 'b'
    })

  open()
  await add()
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('空间不足'))
  await add()

  await waitFor(() =>
    expect(screen.getByRole('button', { name: '添加并编辑' })).toBeEnabled(),
  )

  expect(model.save).toHaveBeenCalledTimes(2)
  expect(model.updateForm).not.toHaveBeenCalled()
})

test('删除导入原文只清理保留的来源，失败后可重试', async () => {
  model.save.mockRejectedValueOnce(Error('删除受阻'))
  open()
  fireEvent.click(await screen.findByRole('button', { name: /导入原文/ }))
  fireEvent.click(await screen.findByRole('button', { name: '删除原文' }))
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('删除受阻'))
  fireEvent.click(screen.getByRole('button', { name: '删除原文' }))
  await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())

  expect(model.save.mock.calls[1][2](model.record)).toStrictEqual({
    ...model.record,
    sourceName: undefined,
    sourceText: undefined,
    unassignedText: undefined,
  })

  expect(model.updateForm).not.toHaveBeenCalled()
})

test('记录加载失败显示重试入口', async () => {
  model.error = '暂时无法读取'
  open()
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(model.retry).toHaveBeenCalledOnce()
})
