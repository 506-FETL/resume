// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, it, expect, vi } from 'vitest'
import { deferred } from '../../../../../../../tests/support/vitest/deferred'
import { makeIdleTask } from '@/modules/optimization/store/types'
import { DerivedJobsDialog } from '../components/tasks-dialog'
import { JdVariantDialog } from '../components/generator-dialog'

const actions = vi.hoisted(() => ({
  startGenerate: vi.fn(),
  showProgress: vi.fn(),
  abortTask: vi.fn(),
  clearTask: vi.fn(),
  bind: vi.fn(),
  context: { id: 'job', resumeId: 'original' },
  setContext: vi.fn(),
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}))

vi.mock('sonner', () => ({ toast: actions.toast }))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  bindJobResume: actions.bind,
}))

vi.mock('@/modules/tracker/store/job-context', () => ({
  useJobContextStore: {
    getState: () => ({
      context: actions.context,
      setContext: actions.setContext,
    }),
  },
}))

vi.mock('@/modules/optimization/store', async () => ({
  makeIdleTask: (await import('@/modules/optimization/store/types'))
    .makeIdleTask,
  default: (select: (state: unknown) => unknown) =>
    select({ ...actions, tasks }),
}))

const tasks: Record<string, ReturnType<typeof makeIdleTask>> = {}

const close = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  actions.context = { id: 'job', resumeId: 'original' }
  tasks.parent = { ...makeIdleTask('parent'), phase: 'parsing' }
})

const jd =
  '负责前端工程化、编辑器和文件上传等组件开发，具备跨端开发与协作经验。'

const props = {
  open: true,
  onOpenChange: close,
  parentResumeId: 'parent',
  recentJds: [],
  initialJd: jd,
  onOpenResume: vi.fn(),
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))

it('任务列表直接展示本页生成任务，可以回到进度弹窗', () => {
  tasks.parent.submittedJd = jd

  render(
    <DerivedJobsDialog
      open
      onOpenChange={close}
      onShowProgress={actions.showProgress}
    />,
  )

  expect(screen.getByText(jd)).toBeTruthy()
  click('查看详情')
  expect(close).toHaveBeenCalledWith(false)
  expect(actions.showProgress).toHaveBeenCalledWith(tasks.parent)
})

it('职位描述未读完时不启动生成，内容就绪后才按来源简历发起', () => {
  tasks.parent = makeIdleTask('parent')

  const { rerender } = render(
    <JdVariantDialog {...props} skipInputStep initialJdLoading />,
  )

  expect(actions.startGenerate).not.toHaveBeenCalled()
  rerender(<JdVariantDialog {...props} skipInputStep />)
  rerender(<JdVariantDialog {...props} skipInputStep />)

  expect(actions.startGenerate).toHaveBeenCalledExactlyOnceWith({
    parentResumeId: 'parent',
    jdText: jd,
  })
})

it('后台生成保留任务，显式取消才中止', () => {
  render(<JdVariantDialog {...props} />)
  click('后台生成')
  expect(close).toHaveBeenCalledWith(false)
  expect(actions.abortTask).not.toHaveBeenCalled()
  expect(actions.toast.info).toHaveBeenCalledOnce()
  click('取消生成')
  expect(actions.abortTask).toHaveBeenCalledWith('parent')
})

it('失败后重试沿用原来的 JD，无需丢弃草稿', async () => {
  tasks.parent.phase = 'error'
  render(<JdVariantDialog {...props} />)
  click('重试')

  expect(actions.startGenerate).toHaveBeenCalledWith({
    parentResumeId: 'parent',
    jdText: jd,
  })

  expect(screen.queryByText(/丢弃/)).toBeNull()
})

it('关联失败允许重试，成功后仅打开派生简历并清除任务', async () => {
  tasks.parent = {
    ...tasks.parent,
    phase: 'success',
    draftResumeId: 'new',
    job: { id: 'job', jdText: jd },
  }

  actions.bind
    .mockRejectedValueOnce(new Error('关联失败'))
    .mockResolvedValueOnce({ id: 'job', resumeId: 'new' })

  render(<JdVariantDialog {...props} jobId='job' />)

  await act(async () => {
    click('用于此岗位并打开')
  })

  expect(actions.toast.error).toHaveBeenCalledWith('关联失败')
  expect(props.onOpenResume).not.toHaveBeenCalled()

  await act(async () => {
    click('用于此岗位并打开')
  })

  expect(actions.bind).toHaveBeenCalledTimes(2)

  expect(actions.bind).toHaveBeenLastCalledWith('job', 'new', 'original')

  expect(actions.setContext).toHaveBeenCalledWith({
    id: 'job',
    resumeId: 'new',
  })

  expect(props.onOpenResume).toHaveBeenCalledExactlyOnceWith('new')
  expect(actions.clearTask).toHaveBeenCalledWith('parent')
})

it('绑定期间刷新了同一岗位的展示信息，关联成功仍打开新简历', async () => {
  tasks.parent = {
    ...tasks.parent,
    phase: 'success',
    draftResumeId: 'new',
    job: { id: 'job', jdText: jd },
  }

  const pending = deferred<typeof actions.context>()

  actions.bind.mockReturnValueOnce(pending.promise)
  render(<JdVariantDialog {...props} jobId='job' />)
  click('用于此岗位并打开')
  await screen.findByRole('button', { name: /正在关联岗位/ })
  actions.context = { ...actions.context }
  await act(async () => pending.resolve({ id: 'job', resumeId: 'new' }))
  expect(props.onOpenResume).toHaveBeenCalledExactlyOnceWith('new')
})

it('绑定期间同一岗位的简历已切换，迟到的关联结果不能改回选择或清除任务', async () => {
  tasks.parent = {
    ...tasks.parent,
    phase: 'success',
    draftResumeId: 'new',
    job: { id: 'job', jdText: jd },
  }

  const pending = deferred<typeof actions.context>()

  actions.bind.mockReturnValueOnce(pending.promise)
  render(<JdVariantDialog {...props} jobId='job' />)
  click('用于此岗位并打开')

  expect(
    await screen.findByRole('button', { name: /正在关联岗位/ }),
  ).toBeDisabled()

  expect(actions.bind).toHaveBeenCalledExactlyOnceWith('job', 'new', 'original')

  actions.context = { id: 'job', resumeId: 'another' }
  await act(async () => pending.resolve({ id: 'job', resumeId: 'new' }))
  expect(actions.setContext).not.toHaveBeenCalled()
  expect(props.onOpenResume).not.toHaveBeenCalled()
  expect(actions.clearTask).not.toHaveBeenCalled()
  expect(actions.toast.success).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
})

it.each([
  ['换岗', 'other', jd],
  ['同岗位改过描述', 'job', jd + '另需算法经验'],
])('%s后不把同一原稿的旧任务当成本次定制', (_, id, jdText) => {
  tasks.parent = {
    ...tasks.parent,
    job: { id, jdText },
    phase: 'success',
    draftResumeId: 'first',
  }

  render(<JdVariantDialog {...props} jobId='job' />)
  expect(screen.queryByRole('button', { name: '用于此岗位并打开' })).toBeNull()
  expect(screen.getByRole('button', { name: '生成岗位版本' })).toBeEnabled()
  expect(actions.startGenerate).not.toHaveBeenCalled()
  expect(actions.bind).not.toHaveBeenCalled()
})

it('其他岗位的任务仍在生成时不取消也不重发，完成后可以开始新任务', () => {
  tasks.parent.job = { id: 'other', jdText: jd }

  const { rerender } = render(<JdVariantDialog {...props} jobId='job' />)

  expect(screen.queryByRole('button', { name: '取消生成' })).toBeNull()
  expect(screen.getByRole('button', { name: '生成岗位版本' })).toBeDisabled()
  tasks.parent = { ...tasks.parent, phase: 'success', draftResumeId: 'first' }
  rerender(<JdVariantDialog {...props} jobId='job' />)
  expect(actions.startGenerate).not.toHaveBeenCalled()
  expect(actions.abortTask).not.toHaveBeenCalled()
  click('生成岗位版本')

  expect(actions.startGenerate).toHaveBeenCalledExactlyOnceWith(
    { parentResumeId: 'parent', jdText: jd },
    { id: 'job', jdText: jd },
  )
})

it('已关窗的绑定迟到时不清掉重开的窗口，也不再导航', async () => {
  tasks.parent = {
    ...tasks.parent,
    phase: 'success',
    draftResumeId: 'new',
    job: { id: 'job', jdText: jd },
  }

  const pending = deferred<typeof actions.context>()

  actions.bind.mockReturnValueOnce(pending.promise)

  const { rerender } = render(<JdVariantDialog {...props} jobId='job' />)

  click('用于此岗位并打开')
  await screen.findByRole('button', { name: /正在关联岗位/ })
  rerender(<JdVariantDialog {...props} jobId='job' open={false} />)
  rerender(<JdVariantDialog {...props} jobId='job' />)
  await act(async () => pending.resolve({ id: 'job', resumeId: 'new' }))
  expect(props.onOpenResume).not.toHaveBeenCalled()
  expect(actions.clearTask).not.toHaveBeenCalled()
  expect(actions.toast.success).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
})

it('普通创建不接管岗位后台任务，明确查看原进度只允许普通打开', () => {
  tasks.parent.job = { id: 'other', jdText: jd }

  const { rerender } = render(<JdVariantDialog {...props} />)

  expect(screen.getByRole('button', { name: '生成岗位版本' })).toBeDisabled()
  rerender(<JdVariantDialog {...props} taskJobId='other' />)
  expect(screen.getByRole('button', { name: '后台生成' })).toBeEnabled()

  tasks.parent = {
    ...tasks.parent,
    phase: 'success',
    draftResumeId: 'finished',
  }

  rerender(<JdVariantDialog {...props} taskJobId='other' />)
  click('打开新简历')
  expect(actions.bind).not.toHaveBeenCalled()
  expect(props.onOpenResume).toHaveBeenCalledExactlyOnceWith('finished')
  expect(actions.startGenerate).not.toHaveBeenCalled()
})

it('跳过输入的入口遇到其他后台任务时，完成后保留输入，等用户主动提交', () => {
  tasks.parent.job = { id: 'other', jdText: jd }

  const view = <JdVariantDialog {...props} jobId='job' skipInputStep />
  const { rerender } = render(view)
  const edited = jd + '新的内容'

  fireEvent.change(screen.getByRole('textbox'), { target: { value: edited } })
  tasks.parent = { ...tasks.parent, phase: 'success' }
  rerender(<JdVariantDialog {...props} jobId='job' skipInputStep />)
  expect(actions.startGenerate).not.toHaveBeenCalled()
  click('生成岗位版本')

  expect(actions.startGenerate).toHaveBeenCalledExactlyOnceWith(
    { parentResumeId: 'parent', jdText: edited },
    { id: 'job', jdText: jd },
  )
})
