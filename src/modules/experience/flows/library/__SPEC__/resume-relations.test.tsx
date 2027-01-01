// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { workspaceQueryClient } from '@/lib/data/query-client'
import QueryProvider from '@/lib/data/query-provider'
import { ExperienceResumeRelations } from '../../relations'
import { useResumeOptions } from '../../relations/use-resume-options'
import { ExperienceSourcePicker } from '../source-picker'

const { query, getRelations, setRelations, list } = vi.hoisted(() => ({
  query: {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockReturnThis(),
    retry: vi.fn(),
  },
  getRelations: vi.fn(),
  setRelations: vi.fn(),
  list: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { from: () => query },
}))

vi.mock('@/modules/resume/contracts/catalog', () => ({
  RESUME_LIBRARY_PAGE_SIZE: 2,
}))

vi.mock('@/modules/experience/adapters/remote/api', () => ({
  getExperienceRelations: getRelations,
  setExperienceRelations: setRelations,
}))

vi.mock('@/modules/experience/adapters/remote/list-page', () => ({
  listArchivePage: list,
}))

vi.mock('@/modules/experience/flows/upload/persist', () => ({
  persistExperienceUpload: vi.fn(),
}))

vi.mock('@/modules/identity/store', () => ({ default: () => 'me' }))

const source = {
  id: 'file',
  currentVersionId: 'v2',
  kind: 'text',
  name: '成果记录',
  status: 'ready',
}

const ref = { sourceId: 'file', versionId: 'v2', name: '成果记录' }

const first = {
  data: [
    { resume_id: 'r1', display_name: '第一份' },
    { resume_id: 'r2', display_name: null },
  ],
  count: 3,
}

afterEach(() => {
  vi.clearAllMocks()
  workspaceQueryClient.clear()
})

async function click(name: RegExp | string) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

async function selectResume(name: string) {
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' })
  fireEvent.click(await screen.findByRole('option', { name }))
}

test('候选列表失败时重试加载，选择第二页简历后只增删目标资料，不丢其他关联', async () => {
  const existing = { ...ref, sourceId: 'other' }
  const close = vi.fn()

  query.retry
    .mockResolvedValueOnce({ count: null, error: {} })
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce({
      data: [{ resume_id: 'r3', display_name: '第三份' }],
      count: 3,
    })

  getRelations
    .mockRejectedValueOnce(new Error('读取失败'))
    .mockResolvedValueOnce([existing])

  setRelations
    .mockResolvedValueOnce([existing, ref])
    .mockResolvedValueOnce([existing])

  render(
    <ExperienceResumeRelations open reference={ref} onOpenChange={close} />,
  )

  await click('重试读取简历')
  await click('加载更多简历')

  await waitFor(() =>
    expect(screen.queryByRole('button', { name: '正在读取简历' })).toBeNull(),
  )

  expect(query.range).toHaveBeenLastCalledWith(2, 3)
  await selectResume('第三份')
  await click('重试读取')
  await screen.findByText('这份资料尚未关联到所选简历。')
  await click('关联这份资料')
  await screen.findByText('这份资料已关联到所选简历。')

  expect(setRelations).toHaveBeenCalledExactlyOnceWith({
    target: 'resume',
    targetId: 'r3',
    changes: [{ sourceId: 'file', versionId: 'v2' }],
  })

  await click('取消关联')
  await screen.findByText('这份资料尚未关联到所选简历。')

  expect(setRelations).toHaveBeenCalledTimes(2)

  expect(setRelations).toHaveBeenLastCalledWith({
    target: 'resume',
    targetId: 'r3',
    changes: [{ sourceId: 'file', versionId: null }],
  })

  await click('完成')
  expect(close).toHaveBeenCalledWith(false)
})

test('切换简历取消旧读取，关联断线后重试只核实当前简历的结果', async () => {
  query.retry.mockResolvedValueOnce(first)

  getRelations
    .mockReturnValueOnce(new Promise(() => {}))
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([ref])

  setRelations.mockRejectedValueOnce(new Error('断网'))

  render(
    <ExperienceResumeRelations open reference={ref} onOpenChange={vi.fn()} />,
  )

  await screen.findByText('加载更多简历')
  await selectResume('第一份')

  const { signal } = getRelations.mock.calls[0][0]

  expect(signal.aborted).toBe(false)
  await selectResume('未命名简历')
  await screen.findByText('这份资料尚未关联到所选简历。')
  expect(signal.aborted).toBe(true)

  await click('关联这份资料')
  expect(await screen.findByRole('alert')).toHaveTextContent('断网')
  expect(screen.getByRole('button', { name: '关联这份资料' })).toBeDisabled()
  await click('重试读取')
  await screen.findByText('这份资料已关联到所选简历。')

  expect(getRelations.mock.calls.map(([input]) => input.targetId)).toEqual([
    'r1',
    'r2',
    'r2',
  ])

  expect(setRelations).toHaveBeenCalledTimes(1)
})

test('候选按账户隔离，翻页断网时仍可使用已加载的简历', async () => {
  query.retry
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce({
      count: 1,
      data: [{ resume_id: 'b', display_name: '乙' }],
    })
    .mockRejectedValueOnce(new Error('断网'))

  const { result, rerender } = renderHook(
    (owner: string) => useResumeOptions(true, owner),
    { initialProps: 'a', wrapper: QueryProvider },
  )

  await waitFor(() => expect(result.current.options).toEqual(first.data))
  rerender('b')
  expect(result.current.options).toEqual([])
  await waitFor(() => expect(result.current.options[0]?.resume_id).toBe('b'))
  rerender('a')

  await act(async () => {
    await result.current.loadMore()
  })

  await waitFor(() => expect(result.current.error).toContain('失败'))
  expect(result.current.options).toEqual(first.data)
  expect(query.retry).toHaveBeenCalledTimes(3)
})

test('末页删除导致越界时回到首页，收到简历变更后重新读取', async () => {
  query.retry
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ error: { code: 'PGRST103' } })
    .mockResolvedValueOnce({ count: 0, data: [] })
    .mockResolvedValueOnce(first)

  render(
    <ExperienceResumeRelations open reference={ref} onOpenChange={vi.fn()} />,
  )

  await click('加载更多简历')
  await screen.findByText(/还没有云端简历/)
  expect(query.range).toHaveBeenLastCalledWith(0, 1)
  act(() => notifyResumeReadChanged('local-refresh'))
  await screen.findByText('加载更多简历')
  expect(query.retry).toHaveBeenCalledTimes(4)
})

test('打开职业档案后立即翻页，不会被初始搜索计时器带回首页', async () => {
  vi.useFakeTimers()

  try {
    list
      .mockResolvedValueOnce({ items: [source], total: 11, hasMore: true })
      .mockResolvedValueOnce({
        items: [{ ...source, id: 'other', name: '第二页资料' }],
        total: 11,
        hasMore: false,
      })

    render(
      <MemoryRouter>
        <QueryProvider>
          <ExperienceSourcePicker
            open
            onOpenChange={vi.fn()}
            onSelect={vi.fn()}
          />
        </QueryProvider>
      </MemoryRouter>,
    )

    await act(() => vi.advanceTimersByTimeAsync(50))
    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    await act(() => vi.advanceTimersByTimeAsync(250))

    expect(screen.getByText('第二页资料')).toBeVisible()
  } finally {
    vi.useRealTimers()
  }
})

test('职业档案选择器保留跨页选择，按名称搜索只提交选中的版本', async () => {
  const select = vi.fn()
  const close = vi.fn()

  list
    .mockRejectedValueOnce(new Error('读取失败'))
    .mockResolvedValueOnce({
      items: [
        source,
        { ...source, id: 'missing', name: '缺少版本', currentVersionId: null },
      ],
      total: 11,
      hasMore: true,
    })
    .mockResolvedValueOnce({
      items: [{ ...source, id: 'other', name: '第二页资料' }],
      total: 11,
      hasMore: false,
    })

  list.mockResolvedValueOnce({ items: [], total: 0, hasMore: false })

  render(
    <MemoryRouter>
      <QueryProvider>
        <ExperienceSourcePicker open onOpenChange={close} onSelect={select} />
      </QueryProvider>
    </MemoryRouter>,
  )

  await click('重新加载')
  fireEvent.click(await screen.findByText(source.name))

  expect(screen.getByRole('option', { name: /缺少版本/ })).toHaveAttribute(
    'aria-disabled',
    'true',
  )

  await click('下一页')
  fireEvent.click(await screen.findByText('第二页资料'))
  await click('上一页')
  fireEvent.click(await screen.findByText(source.name))

  fireEvent.change(screen.getByPlaceholderText('搜索资料名称'), {
    target: { value: '其他' },
  })

  await screen.findByText('没有找到同名资料')

  expect(list).toHaveBeenCalledWith('其他', 0, undefined)

  await click('加入对话（1）')

  expect(select).toHaveBeenCalledWith([
    { ...ref, sourceId: 'other', name: '第二页资料' },
  ])

  expect(close).toHaveBeenCalledWith(false)
})
