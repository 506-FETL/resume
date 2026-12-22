// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Link } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { JobContextBar, JobContextGate } from '..'
import { useJobContextStore } from '@/lib/job-context-store'

const api = vi.hoisted(() => ({
  load: vi.fn(),
  set: vi.fn(),
  history: vi.fn(),
  optimize: vi.fn(),
}))

vi.mock('@/lib/job-context', async () => ({
  ...(await import('@/lib/job-context-store')),
  ...(await import('@/lib/job-context-url')),
  readJobContext: api.load,
}))

vi.mock('@/store/resume/current', () => ({
  default: { getState: () => ({ setCurrentResume: api.set }) },
}))

vi.mock('@/store/user', async () => ({
  default: (await import('zustand')).create(() => ({
    currentUser: { id: 'reader' },
  })),
}))

vi.mock('@/routes/history', () => ({
  isHistoryPage: (path: string) => path === '/history',
  prepareHistoryTarget: api.history,
}))

vi.mock('@/routes/optimize', () => ({
  isOptimizePage: (path: string) => path === '/optimize',
  prepareOptimizeReport: api.optimize,
}))

vi.mock('@/routes/library', () => ({
  isResumeLibrary: (path: string) => path === '/resume',
}))

vi.mock('@/components/route-skeleton', () => ({
  RouteSkeleton: ({ label }: { label: string }) => <span>{label}</span>,
}))

const context = {
  id: 'job',
  userId: 'reader',
  resumeId: 'resume',
  resumeType: 'default',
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

afterEach(() => vi.resetAllMocks())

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
    expect(api.set).toHaveBeenCalledWith('resume', 'default')
    expect(prepare).toHaveBeenCalledWith('reader', 'job', 'resume')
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
