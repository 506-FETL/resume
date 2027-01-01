// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Link, useLocation } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { JobContextBar, JobContextGate } from '..'
import useUserStore from '@/modules/identity/store'
import { useJobContextStore } from '@/modules/tracker/store/job-context'

const api = vi.hoisted(() => ({
  load: vi.fn(),
  set: vi.fn(),
  history: vi.fn(),
  optimize: vi.fn(),
}))

vi.mock('@/modules/tracker/flows/job-context', () => ({
  readJobContext: api.load,
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: { getState: () => ({ setCurrentResume: api.set }) },
}))

vi.mock('@/modules/identity/store', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'reader' },
    authStatus: 'authenticated',
  })),
}))

vi.mock('@/routes/resume/history', () => ({
  isHistoryPage: (path: string) => path === '/history',
  prepareHistoryTarget: api.history,
}))

vi.mock('@/routes/optimization/prepare', () => ({
  isOptimizePage: (path: string) => path === '/optimize',
  prepareOptimizeReport: api.optimize,
}))

vi.mock('@/app/route-skeleton', () => ({
  RouteSkeleton: ({ label }: { label: string }) => <span>{label}</span>,
}))

const context = {
  id: 'job',
  userId: 'reader',
  resumeId: 'resume',

  company: '甲',
  position: '研发',
}

function show(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Link to='/resume/editor'>脱离上下文</Link>
      <JobContextGate>
        <JobContextBar />
        <p>已就绪</p>
      </JobContextGate>
    </MemoryRouter>,
  )
}

afterEach(() => {
  workspaceQueryClient.clear()
  vi.resetAllMocks()
})

it.each([
  ['/history', api.history],
  ['/optimize', api.optimize],
] as const)(
  '%s 核验归属后才展示内容并预取目标，不提前取岗位正文',
  async (path, prepare) => {
    api.load.mockResolvedValueOnce(context)

    const { unmount } = show(path + '?jobId=job')

    expect(screen.getByText('正在加载岗位信息')).toBeInTheDocument()
    expect(screen.queryByText('已就绪')).toBeNull()
    expect(await screen.findByText('甲 · 研发')).toBeInTheDocument()
    expect(api.load).toHaveBeenCalledWith('job', expect.any(AbortSignal), false)
    expect(api.set).toHaveBeenCalledWith('resume')
    expect(prepare).toHaveBeenCalledWith('reader', 'resume')
    unmount()
    expect(useJobContextStore.getState().context).toBeNull()
  },
)

it('编辑页读取失败可重试，缺少目标简历时给出带岗位参数的选择入口', async () => {
  api.load
    .mockRejectedValueOnce(new Error('访问超时'))
    .mockResolvedValueOnce({ ...context, resumeId: null })

  show('/resume/editor?jobId=job')
  expect(await screen.findByText('访问超时')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '重试' }))

  expect(
    await screen.findByRole('link', { name: '选择或创建简历' }),
  ).toHaveAttribute('href', '/resume?jobId=job')

  expect(api.load).toHaveBeenLastCalledWith(
    'job',
    expect.any(AbortSignal),
    true,
  )

  expect(api.set).not.toHaveBeenCalled()
})

it('离开目标后中止未完成请求，忽略迟到结果', async () => {
  let finish!: (value: typeof context) => void

  api.load.mockReturnValueOnce(
    new Promise((done) => {
      finish = done
    }),
  )

  show('/resume?jobId=job')
  fireEvent.click(screen.getByText('脱离上下文'))
  expect(api.load.mock.calls[0][1].aborted).toBe(true)
  await act(async () => finish(context))
  expect(screen.getByText('已就绪')).toBeInTheDocument()
  expect(api.set).not.toHaveBeenCalled()
  expect(useJobContextStore.getState().context).toBeNull()
})

it('简历库退场晚于编辑器读取时，旧页不重读岗位，卸载后仍保留新页的绑定', async () => {
  // 工作台按路径保留正在退出的页面，两个入口同时看到编辑器的新地址。
  function Pages({ leaving }: { leaving: boolean }) {
    const { pathname } = useLocation()

    return (
      <>
        {leaving && (
          <JobContextGate key='library'>
            <Link to='/resume/editor?jobId=job'>编辑第二份</Link>
          </JobContextGate>
        )}
        {pathname === '/resume/editor' && (
          <JobContextGate key='editor'>
            <JobContextBar />
            <p>编辑器</p>
          </JobContextGate>
        )}
      </>
    )
  }

  const pages = (leaving: boolean) => (
    <MemoryRouter initialEntries={['/resume?jobId=job']}>
      <Pages leaving={leaving} />
    </MemoryRouter>
  )

  const bound = { ...context, resumeId: 'second' }

  api.load
    .mockResolvedValueOnce({ ...context, resumeId: null })
    .mockResolvedValue(bound)

  const view = render(pages(true))

  const edit = await screen.findByText('编辑第二份')

  await workspaceQueryClient.invalidateQueries({
    queryKey: ['job-context'],
    refetchType: 'none',
  })

  fireEvent.click(edit)
  expect(await screen.findByText('编辑器')).toBeInTheDocument()
  expect(useJobContextStore.getState().context).toEqual(bound)
  view.rerender(pages(false))
  expect(useJobContextStore.getState().context).toEqual(bound)
  expect(screen.getByText('甲 · 研发')).toBeInTheDocument()
  expect(api.load).toHaveBeenCalledTimes(2)
  expect(api.set).toHaveBeenCalledExactlyOnceWith('second')
  view.unmount()
  expect(useJobContextStore.getState().context).toBeNull()
})

it('同一路径改选岗位后取消旧读取，上一份结果不会替换当前简历', async () => {
  let finish!: (value: typeof context) => void

  api.load
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    .mockResolvedValueOnce({
      ...context,
      id: 'next',
      resumeId: 'second',
      company: '乙',
    })

  render(
    <MemoryRouter initialEntries={['/resume/editor?jobId=job']}>
      <Link to='/resume/editor?jobId=next'>换岗位</Link>
      <JobContextGate>
        <JobContextBar />
      </JobContextGate>
    </MemoryRouter>,
  )

  fireEvent.click(screen.getByText('换岗位'))
  expect(await screen.findByText('乙 · 研发')).toBeInTheDocument()
  expect(api.load.mock.calls[0][1].aborted).toBe(true)
  await act(async () => finish(context))
  expect(useJobContextStore.getState().context?.id).toBe('next')
  expect(api.set).toHaveBeenCalledExactlyOnceWith('second')
})

it('保留岗位参数返回跟进页时不重读，回到同一岗位复用新鲜结果', async () => {
  api.load.mockResolvedValueOnce(context)

  render(
    <MemoryRouter initialEntries={['/resume/editor?jobId=job']}>
      <Link to='/resume/editor?jobId=job'>返回编辑</Link>
      <JobContextGate>
        <JobContextBar />
      </JobContextGate>
    </MemoryRouter>,
  )

  expect(await screen.findByText('甲 · 研发')).toBeInTheDocument()
  fireEvent.click(screen.getByText('返回岗位'))
  expect(api.load).toHaveBeenCalledTimes(1)
  expect(useJobContextStore.getState().context).toBeNull()
  fireEvent.click(screen.getByText('返回编辑'))
  expect(await screen.findByText('甲 · 研发')).toBeInTheDocument()
  expect(api.load).toHaveBeenCalledTimes(1)
})

it('同一路径切换账户后，旧回执不能替换新账户的岗位和简历', async () => {
  let finish!: (value: typeof context) => void
  const initial = useUserStore.getState().currentUser!

  api.load
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    .mockResolvedValueOnce({
      ...context,
      userId: 'other',
      resumeId: 'other-resume',
      company: '乙',
    })

  const view = show('/resume/editor?jobId=job')

  try {
    act(() =>
      useUserStore.setState({ currentUser: { ...initial, id: 'other' } }),
    )

    expect(await screen.findByText('乙 · 研发')).toBeInTheDocument()
    expect(api.load.mock.calls[0][1].aborted).toBe(true)
    await act(async () => finish(context))
    expect(useJobContextStore.getState().context?.userId).toBe('other')
    expect(api.set).toHaveBeenCalledExactlyOnceWith('other-resume')
  } finally {
    view.unmount()
    useUserStore.setState({ currentUser: initial })
  }
})

it('身份尚未确认时保持骨架屏，不提前请求岗位或闪烁登录报错', async () => {
  const initial = useUserStore.getState()

  useUserStore.setState({ currentUser: null, authStatus: 'unknown' })
  api.load.mockResolvedValueOnce(context)

  const view = show('/resume/editor?jobId=job')

  try {
    expect(screen.getByText('正在加载岗位信息')).toBeInTheDocument()
    expect(screen.queryByText('岗位加载失败')).toBeNull()
    expect(api.load).not.toHaveBeenCalled()

    act(() =>
      useUserStore.setState({
        currentUser: initial.currentUser,
        authStatus: 'authenticated',
      }),
    )

    expect(await screen.findByText('甲 · 研发')).toBeInTheDocument()
    expect(api.load).toHaveBeenCalledTimes(1)
  } finally {
    view.unmount()

    useUserStore.setState({
      currentUser: initial.currentUser,
      authStatus: initial.authStatus,
    })
  }
})
