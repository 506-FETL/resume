// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react'
import { beforeEach, it, expect, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { makeIdleTask } from '@/store/jd-variant/types'
import { DerivedJobsDialog } from '../components/tasks-dialog'
import { useDerivedTasks } from '../components/tasks-dialog/use-derived-tasks'
import { JdVariantDialog } from '../components/generator-dialog'

const actions = vi.hoisted(() => ({
  deleteLocal: vi.fn(),
  deleteCloud: vi.fn(),
  startGenerate: vi.fn(),
  discardTask: vi.fn(),
  abortTask: vi.fn(),
  clearTask: vi.fn(),
  loadLibraryPendingItems: vi.fn(),
  refreshLibrary: vi.fn(),
  loadLibraryParents: vi.fn(),
  openDeriveFor: vi.fn(),
  bind: vi.fn(),
  context: { id: 'job', resumeId: 'original' },
  setContext: vi.fn(),
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}))

vi.mock('sonner', () => ({ toast: actions.toast }))

vi.mock('@/composition/resume/drafts/cloud-drafts', () => ({
  deleteDraftVariant: actions.deleteCloud,
}))

vi.mock('@/composition/resume/drafts/local-drafts', () => ({
  deleteOfflineDraftVariant: actions.deleteLocal,
}))

vi.mock('@/flows/tracker/job-context', () => ({
  bindJobResume: actions.bind,
}))

vi.mock('@/store/tracker/job-context', () => ({
  useJobContextStore: {
    getState: () => ({
      context: actions.context,
      setContext: actions.setContext,
    }),
  },
}))

vi.mock('@/flows/optimization/variants', async () => ({
  makeIdleTask: (await import('@/store/jd-variant/types')).makeIdleTask,
  default: (select: (state: unknown) => unknown) =>
    select({ ...actions, tasks }),
}))

vi.mock('@/store/resume-library', () => ({
  default: (select: (state: unknown) => unknown) => select(library),
}))

const tasks: Record<string, ReturnType<typeof makeIdleTask>> = {}

const row = (
  resume_id: string,
  parent_resume_id: string,
  derived_status = 'generating',
) => ({
  resume_id,
  parent_resume_id,
  derived_status,
  display_name: '草稿' + resume_id,
  updated_at: 'r1',
})

const library = {
  ...actions,
  libraryActive: true,
  libraryPendingLoading: false,
  libraryPendingError: null,
  libraryPendingItems: [
    row('d1', 'parent'),
    row('d2', 'missing'),
    row('d3', 'missing'),
    row('d4', 'unknown'),
    row('local-failed', 'parent', 'failed'),
  ],
  libraryParents: {
    parent: { resume_id: 'parent', display_name: '原简历' },
    missing: null,
  },
  libraryParentErrors: { unknown: '超时' },
}

const close = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  actions.context = { id: 'job', resumeId: 'original' }
  tasks.parent = { ...makeIdleTask('parent'), phase: 'parsing' }
})

it('按来源合并本地和云端生成任务，区分来源已删除与读取失败，支持重试和继续查看', () => {
  render(<DerivedJobsDialog open onOpenChange={close} />)
  expect(actions.loadLibraryPendingItems).toHaveBeenCalledOnce()
  expect(screen.getAllByRole('listitem')).toHaveLength(3)
  expect(screen.getByText('来源简历已删除')).toBeInTheDocument()
  expect(screen.getByText('来源名称读取失败')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '重试来源名称' }))
  expect(actions.loadLibraryParents).toHaveBeenLastCalledWith(['unknown'])
  fireEvent.click(screen.getByRole('button', { name: '查看进度' }))
  expect(actions.openDeriveFor).toHaveBeenCalledWith('parent')
  expect(close).toHaveBeenCalledWith(false)
})

it('按任务来源丢弃正确草稿，失败保留操作入口，重试不删除已有副本', async () => {
  const { result, rerender } = renderHook(
    (open: boolean) => useDerivedTasks(open, close),
    { initialProps: false },
  )

  expect(actions.loadLibraryPendingItems).not.toHaveBeenCalled()
  rerender(true)

  const [running, db] = result.current.runningItems

  await act(() => result.current.discardRunning(running))
  expect(actions.discardTask).toHaveBeenCalledWith('parent')
  actions.deleteCloud.mockRejectedValueOnce(new Error('草稿正在使用'))
  await act(() => result.current.discardRunning(db))

  expect(actions.deleteCloud).toHaveBeenCalledWith({
    draftId: 'd2',
    revision: 'r1',
    status: 'generating',
    parentResumeId: 'missing',
  })

  expect(actions.toast.error).toHaveBeenCalledWith('草稿正在使用')
  expect(result.current.pendingId).toBeNull()
  expect(actions.refreshLibrary).toHaveBeenCalledOnce()
  actions.deleteLocal.mockRejectedValueOnce(new Error('写入失败'))
  await act(() => result.current.handleFailedTask('local-failed'))
  expect(close).not.toHaveBeenCalled()
  await act(() => result.current.handleFailedTask('local-failed', 'parent'))

  expect(actions.deleteLocal).toHaveBeenCalledWith({
    draftId: 'local-failed',
    revision: 'r1',
    status: 'failed',
    parentResumeId: 'parent',
  })

  expect(actions.deleteLocal).toHaveBeenCalledOnce()
  expect(actions.refreshLibrary).toHaveBeenCalledOnce()
  expect(actions.openDeriveFor).toHaveBeenCalledWith('parent')
  expect(close).toHaveBeenCalledWith(false)
})

it('失败任务重试使用原简历，丢弃只清理该草稿', async () => {
  render(<DerivedJobsDialog open onOpenChange={close} />)
  fireEvent.mouseDown(screen.getByRole('tab', { name: /失败/ }), { button: 0 })

  const panel = within(await screen.findByRole('tabpanel'))

  expect(panel.getByText('草稿local-failed')).toBeInTheDocument()

  await act(async () => {
    fireEvent.click(panel.getByRole('button', { name: '丢弃' }))
  })

  expect(actions.deleteLocal).toHaveBeenCalledWith({
    draftId: 'local-failed',
    revision: 'r1',
    status: 'failed',
    parentResumeId: 'parent',
  })

  expect(close).not.toHaveBeenCalled()

  await act(async () => {
    fireEvent.click(panel.getByRole('button', { name: '重试' }))
  })

  expect(actions.openDeriveFor).toHaveBeenCalledWith('parent')
  expect(actions.deleteLocal).toHaveBeenCalledOnce()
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

it('职位描述未读完时不启动生成，内容就绪后才按来源简历发起', () => {
  tasks.parent = makeIdleTask('parent')

  const { rerender } = render(
    <JdVariantDialog {...props} skipInputStep initialJdLoading />,
  )

  expect(actions.startGenerate).not.toHaveBeenCalled()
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

it('失败任务重试沿用 JD，丢弃失败提示并保持窗口打开', async () => {
  tasks.parent.phase = 'error'
  render(<JdVariantDialog {...props} />)
  click('重试')

  expect(actions.startGenerate).toHaveBeenCalledWith({
    parentResumeId: 'parent',
    jdText: jd,
  })

  actions.discardTask.mockRejectedValueOnce(new Error('丢弃失败'))

  await act(async () => {
    click('丢弃草稿')
  })

  expect(actions.toast.error).toHaveBeenCalledWith('丢弃失败')
  expect(close).not.toHaveBeenCalled()

  await act(async () => {
    click('丢弃草稿')
  })

  expect(close).toHaveBeenCalledWith(false)
})

it('关联失败允许重试，成功后仅打开派生简历并清除任务', async () => {
  tasks.parent = { ...tasks.parent, phase: 'success', draftResumeId: 'new' }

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

  expect(actions.bind).toHaveBeenLastCalledWith(
    'job',
    'new',
    expect.any(Function),
    'original',
  )

  expect(actions.setContext).toHaveBeenCalledWith({
    id: 'job',
    resumeId: 'new',
  })

  expect(props.onOpenResume).toHaveBeenCalledExactlyOnceWith('new')
  expect(actions.clearTask).toHaveBeenCalledWith('parent')
})

it('成功后仍可点击丢弃，删除失败时弹窗保留', async () => {
  tasks.parent = { ...tasks.parent, phase: 'success', draftResumeId: 'draft' }
  render(<JdVariantDialog {...props} />)
  actions.discardTask.mockRejectedValueOnce(new Error('岗位副本已更改'))

  await act(async () => {
    click('丢弃')
  })

  expect(actions.discardTask).toHaveBeenCalledWith('parent')
  expect(actions.toast.error).toHaveBeenCalledWith('岗位副本已更改')
  expect(close).not.toHaveBeenCalled()

  await act(async () => {
    click('丢弃')
  })

  expect(close).toHaveBeenCalledWith(false)
})

it('绑定期间同一岗位的简历已切换，迟到的关联结果不能改回选择或清除任务', async () => {
  tasks.parent = { ...tasks.parent, phase: 'success', draftResumeId: 'new' }

  const pending = deferred<typeof actions.context>()

  actions.bind.mockReturnValueOnce(pending.promise)
  render(<JdVariantDialog {...props} jobId='job' />)
  click('用于此岗位并打开')

  expect(actions.bind).toHaveBeenCalledExactlyOnceWith(
    'job',
    'new',
    expect.any(Function),
    'original',
  )

  const current = actions.bind.mock.calls[0][2]

  expect(current()).toBe(true)
  actions.context = { id: 'job', resumeId: 'another' }
  expect(current()).toBe(false)
  await act(async () => pending.resolve({ id: 'job', resumeId: 'new' }))
  expect(actions.setContext).not.toHaveBeenCalled()
  expect(props.onOpenResume).not.toHaveBeenCalled()
  expect(actions.clearTask).not.toHaveBeenCalled()
  expect(actions.toast.success).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
})
