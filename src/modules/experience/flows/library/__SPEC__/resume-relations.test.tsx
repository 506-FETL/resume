// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { workspaceQueryClient } from '@/lib/data/query-client'
import QueryProvider from '@/lib/data/query-provider'
import { ExperienceResumeRelations } from '../../relations'
import { ExperienceSourcePicker } from '../source-picker'

const { query, getRelations, setRelations, list, search } = vi.hoisted(() => ({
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
  search: vi.fn(),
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
  listExperienceSources: search,
}))

vi.mock('@/modules/experience/adapters/remote/list-page', () => ({
  listArchivePage: list,
}))

vi.mock('@/modules/experience/flows/upload/persist', () => ({
  persistExperienceUpload: vi.fn(),
}))

vi.mock('@/modules/identity/store', () => ({
  default: {
    getState: () => ({ currentUser: { id: 'me' } }),
    subscribe: vi.fn(),
  },
}))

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
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' })
  fireEvent.click(await screen.findByRole('option', { name: '第三份' }))
  await click('重试读取')
  await screen.findByText('这份资料尚未关联到所选简历。')
  await click('关联这份资料')
  await screen.findByText('这份资料已关联到所选简历。')

  const { signal } = getRelations.mock.calls[1][0]

  expect(signal.aborted).toBe(false)

  expect(setRelations).toHaveBeenCalledExactlyOnceWith({
    target: 'resume',
    targetId: 'r3',
    changes: [{ sourceId: 'file', expectedVersionId: null, versionId: 'v2' }],
    signal,
  })

  await click('取消关联')
  await screen.findByText('这份资料尚未关联到所选简历。')

  expect(setRelations).toHaveBeenCalledTimes(2)

  expect(setRelations).toHaveBeenLastCalledWith({
    target: 'resume',
    targetId: 'r3',
    changes: [{ sourceId: 'file', expectedVersionId: 'v2', versionId: null }],
    signal,
  })

  await click('完成')
  expect(close).toHaveBeenCalledWith(false)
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

  search.mockResolvedValueOnce({ items: [], total: 0, hasMore: false })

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

  expect(search).toHaveBeenCalledWith(
    expect.objectContaining({ query: '其他', offset: 0 }),
  )

  await click('加入对话（1）')

  expect(select).toHaveBeenCalledWith([
    { ...ref, sourceId: 'other', name: '第二页资料' },
  ])

  expect(close).toHaveBeenCalledWith(false)
})
