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
import { deferred } from '../../../../../../../tests/support/vitest/deferred'
import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { useJdVariantGenerator } from '../hooks/use-generator'
import { makeIdleTask } from '@/modules/optimization/store/types'
import { DerivedJobsDialog } from '../components/tasks-dialog'
import { useDerivedTasks } from '../components/tasks-dialog/use-derived-tasks'
import { JdVariantDialog } from '../components/generator-dialog'

const actions = vi.hoisted(() => ({
  deleteLocal: vi.fn(),
  deleteCloud: vi.fn(),
  startGenerate: vi.fn(),
  showProgress: vi.fn(),
  discardTask: vi.fn(),
  abortTask: vi.fn(),
  clearTask: vi.fn(),
  loadLibraryPendingItems: vi.fn(),
  invalidateLibrary: vi.fn(async () => {}),
  loadLibraryParents: vi.fn(),
  retryDraft: vi.fn(),
  openDeriveFor: vi.fn(),
  bind: vi.fn(),
  context: { id: 'job', resumeId: 'original' },
  setContext: vi.fn(),
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}))

vi.mock('sonner', () => ({ toast: actions.toast }))

vi.mock('@/modules/resume/adapters/supabase/cloud-drafts', () => ({
  deleteDraftVariant: actions.deleteCloud,
}))

vi.mock('@/modules/resume/adapters/indexeddb/variants', () => ({
  deleteOfflineDraftVariant: actions.deleteLocal,
}))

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

vi.mock('@/modules/resume/library/store', () => ({
  default: Object.assign(
    (select: (state: unknown) => unknown) => select(library),
    {
      getState: () => library,
      setState: (patch: object) => Object.assign(library, patch),
    },
  ),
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
  libraryActive: false,
  libraryGeneration: 1,
  syncingIds: new Set<string>(),
  _localDeletingIds: new Set<string>(),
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
  render(
    <DerivedJobsDialog
      open
      onOpenChange={close}
      onShowProgress={actions.showProgress}
      onRetryDraft={actions.retryDraft}
    />,
  )

  expect(actions.loadLibraryPendingItems).toHaveBeenCalledOnce()
  expect(screen.getAllByRole('listitem')).toHaveLength(3)
  expect(screen.getByText('来源简历已删除')).toBeInTheDocument()
  expect(screen.getByText('来源名称读取失败')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '重试来源名称' }))
  expect(actions.loadLibraryParents).toHaveBeenLastCalledWith(['unknown'])
  fireEvent.click(screen.getByRole('button', { name: '查看进度' }))
  expect(actions.showProgress).toHaveBeenCalledExactlyOnceWith(tasks.parent)
  expect(close).toHaveBeenCalledWith(false)
})

it('按任务来源丢弃正确草稿，失败保留操作入口，重试不删除已有副本', async () => {
  const { result, rerender } = renderHook(
    (open: boolean) => useDerivedTasks(open, close, actions.retryDraft),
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
  expect(actions.invalidateLibrary).not.toHaveBeenCalled()
  actions.deleteLocal.mockRejectedValueOnce(new Error('写入失败'))
  await act(() => result.current.handleFailedTask('local-failed'))
  expect(close).not.toHaveBeenCalled()
  tasks.parent.phase = 'error'
  await act(() => result.current.handleFailedTask('local-failed', 'parent'))

  expect(actions.deleteLocal).toHaveBeenCalledWith({
    draftId: 'local-failed',
    revision: 'r1',
    status: 'failed',
    parentResumeId: 'parent',
  })

  expect(actions.deleteLocal).toHaveBeenCalledOnce()
  expect(actions.invalidateLibrary).not.toHaveBeenCalled()
  expect(actions.retryDraft).toHaveBeenCalledWith('parent', 'local-failed')
  expect(actions.clearTask).toHaveBeenCalledWith('parent')
  expect(close).toHaveBeenCalledWith(false)
})

it('失败任务重试使用原简历，丢弃只清理该草稿', async () => {
  tasks.parent.phase = 'success'

  render(
    <DerivedJobsDialog
      open
      onOpenChange={close}
      onShowProgress={actions.showProgress}
      onRetryDraft={actions.retryDraft}
    />,
  )

  fireEvent.mouseDown(screen.getByRole('tab', { name: /失败/ }), { button: 0 })

  const panel = within(await screen.findByRole('tabpanel'))

  expect(panel.getByText('草稿local-failed')).toBeInTheDocument()

  await act(async () => {
    fireEvent.click(panel.getByRole('button', { name: '丢弃' }))
  })

  expect(actions.invalidateLibrary).toHaveBeenCalledOnce()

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

  expect(actions.retryDraft).toHaveBeenCalledWith('parent', 'local-failed')
  expect(actions.clearTask).toHaveBeenCalledWith('parent')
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
  tasks.parent.draftResumeId = 'failed'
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

it('同一原稿仍在生成时，重试失败草稿保留后台任务', async () => {
  const { result } = renderHook(() =>
    useDerivedTasks(true, close, actions.retryDraft),
  )

  await act(() => result.current.handleFailedTask('local-failed', 'parent'))
  expect(actions.clearTask).not.toHaveBeenCalled()
  expect(actions.retryDraft).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
})

it.each([true, false])(
  '恢复失败任务后仅在点击重试时使用实际提交的描述，绑定岗位 %s',
  (bound) => {
    const edited = jd + '手动补充的描述'

    tasks.parent = {
      ...tasks.parent,
      phase: 'error',
      submittedJd: edited,
      job: bound ? { id: 'job', jdText: jd } : undefined,
    }

    render(
      <JdVariantDialog
        {...props}
        jobId={bound ? 'job' : undefined}
        initialJd={bound ? jd : ''}
      />,
    )

    expect(actions.startGenerate).not.toHaveBeenCalled()
    click('重试')

    expect(actions.startGenerate.mock.calls[0]?.[0]).toEqual({
      parentResumeId: 'parent',
      jdText: edited,
    })
  },
)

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

it('失败副本按原文和原修订重试，修改职位描述则另建副本', () => {
  tasks.parent = makeIdleTask('parent')

  const retryDraft = { draftId: 'failed', revision: 'r1' }

  render(<JdVariantDialog {...props} retryDraft={retryDraft} />)
  click('生成岗位版本')

  expect(actions.startGenerate).toHaveBeenCalledExactlyOnceWith({
    parentResumeId: 'parent',
    jdText: jd,
    retryDraft,
  })

  const edited = jd + '新职位'

  fireEvent.change(screen.getByRole('textbox'), { target: { value: edited } })
  click('生成岗位版本')

  expect(actions.startGenerate).toHaveBeenLastCalledWith({
    parentResumeId: 'parent',
    jdText: edited,
    forkedFrom: retryDraft,
  })
})

it('同一岗位重试失败，收到新失败修订后再发起，冲突后不能另建', () => {
  const job = { id: 'job', jdText: jd }
  const draft = { draftId: 'failed', revision: 'r2', parentResumeId: 'parent' }

  tasks.parent = {
    ...tasks.parent,
    job,
    submittedJd: jd,
    phase: 'error',
    draftResumeId: 'failed',
    draftRevision: { ...draft, status: 'generating' },
  }

  const { rerender } = render(<JdVariantDialog {...props} jobId='job' />)

  expect(screen.getByRole('button', { name: '重试' })).toBeDisabled()

  tasks.parent = {
    ...tasks.parent,
    draftRevision: { ...draft, revision: 'r3', status: 'failed' },
  }

  rerender(<JdVariantDialog {...props} jobId='job' />)
  click('重试')

  expect(actions.startGenerate).toHaveBeenCalledExactlyOnceWith(
    {
      parentResumeId: 'parent',
      jdText: jd,
      retryDraft: { draftId: 'failed', revision: 'r3' },
    },
    job,
  )

  tasks.parent = {
    ...tasks.parent,
    draftRevision: undefined,
    draftResumeId: null,
    retryDraft: null,
  }

  rerender(<JdVariantDialog {...props} jobId='job' />)
  expect(screen.getByRole('button', { name: '重试' })).toBeDisabled()
})

it('明确重试在创建副本前解析失败，再试仍指向原副本', () => {
  const retryDraft = { draftId: 'failed', revision: 'r1' }

  tasks.parent = {
    ...tasks.parent,
    submittedJd: jd,
    phase: 'error',
    retryDraft,
  }

  render(<JdVariantDialog {...props} />)
  click('重试')

  expect(actions.startGenerate).toHaveBeenCalledExactlyOnceWith({
    parentResumeId: 'parent',
    jdText: jd,
    retryDraft,
  })
})

it('切号再回来时旧弹窗回调不能重试、取消、清理或丢弃同一原稿的新任务', async () => {
  const { result, unmount } = renderHook(() => useJdVariantGenerator('parent'))
  const old = result.current

  act(() => {
    useUserStore.getState().setCurrentUser({ id: 'other' } as SupabaseUser)
    useUserStore.getState().setCurrentUser(null)
  })

  await old.generate({ parentResumeId: 'parent', jdText: jd })
  old.abort()
  old.reset()
  await old.discardDraft()
  expect(actions.startGenerate).not.toHaveBeenCalled()
  expect(actions.abortTask).not.toHaveBeenCalled()
  expect(actions.clearTask).not.toHaveBeenCalled()
  expect(actions.discardTask).not.toHaveBeenCalled()
  unmount()
})

it('账户已切换时，任务列表的旧操作不能清除任务、重试或丢弃草稿', async () => {
  const { result } = renderHook(() =>
    useDerivedTasks(true, close, actions.retryDraft),
  )

  const old = result.current
  const [running] = old.runningItems

  library.libraryGeneration++
  tasks.parent.phase = 'error'

  await act(async () => {
    await old.discardRunning(running)
    await old.handleFailedTask('local-failed', 'parent')
    await old.handleFailedTask('local-failed')
  })

  expect(actions.discardTask).not.toHaveBeenCalled()
  expect(actions.retryDraft).not.toHaveBeenCalled()
  expect(actions.clearTask).not.toHaveBeenCalled()
  expect(actions.deleteLocal).not.toHaveBeenCalled()
})

it.each(['error', 'aborted'] as const)(
  '未拿到草稿回执时 %s 只能关闭窗口，不误导用户丢弃原副本',
  (phase) => {
    tasks.parent = {
      ...makeIdleTask('parent'),
      phase,
      retryDraft: { draftId: 'existing', revision: 'r1' },
      submittedJd: jd,
    }

    render(<JdVariantDialog {...props} />)
    expect(screen.queryAllByText(/丢弃/)).toHaveLength(0)
    click('关闭窗口')
    expect(close).toHaveBeenCalledExactlyOnceWith(false)
    expect(actions.discardTask).not.toHaveBeenCalled()
  },
)
