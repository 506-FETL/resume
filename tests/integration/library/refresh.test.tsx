// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  libraryQuery,
  libraryCountsQuery,
} from '@/modules/resume/library/store/library/queries'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import * as catalog from '@/modules/resume/adapters/supabase/catalog/library'
import * as offline from '@/modules/resume/adapters/indexeddb/library-index'
import * as offlineSummaries from '@/modules/resume/adapters/indexeddb/summaries'
import * as events from '@/modules/resume/adapters/supabase/library-events'
import type { ResumeListItem } from '@/modules/resume/contracts/catalog'
import ResumePage from '@/pages/resume/components/library-page'
import { libraryCard } from '@/pages/resume/store/cards'
import user, { type SupabaseUser } from '@/modules/identity/store'
import store from '@/modules/resume/library/store'
import { deferred } from '../../support/vitest/deferred'

vi.mock(
  '@/modules/template/flows/preview/components/resume-focus-preview',
  () => ({
    default: () => null,
  }),
)

vi.mock('@/modules/template/store/use-template-name', () => ({
  useTemplateName: () => ({ loading: false }),
}))

const originalScroll = HTMLElement.prototype.scrollTo
const state = store.getState
const zero = { all: 0, roots: 0, variants: 0, readyVariants: 0, pending: 0 }

const rows = Array.from(
  { length: 11 },
  (_, index): ResumeListItem => ({
    resume_id:
      '00000000-0000-4000-8000-' + String(11 - index).padStart(12, '0'),
    display_name: '测试' + (11 - index),
    type: 'default',
    created_at: '2026-12-26',
    updated_at: '2026-12-26T12:00:00Z',
    isOffline: false,
  }),
)

beforeEach(async () => {
  HTMLElement.prototype.scrollTo = vi.fn()
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
  vi.spyOn(events, 'subscribeToResumeConfigUpdates').mockReturnValue(vi.fn())

  vi.spyOn(offline, 'readSearchIndex').mockResolvedValue({
    ids: [],
    names: new Map(),
    descriptions: new Map(),
  })

  vi.spyOn(offline, 'getOrderedOfflineResumeIds').mockResolvedValue([])

  vi.spyOn(offline, 'getOfflineResumeLibraryGroups').mockResolvedValue({
    counts: zero,
    parents: new Set(),
    ready: new Set(),
    pending: new Set(),
  })

  vi.spyOn(offline, 'getOfflineResumeLibraryIndex').mockResolvedValue({
    all: [],
    roots: [],
    variants: [],
    pending: [],
    variantCount: 0,
  })

  await libraryCard.load()
})

afterEach(() => {
  cleanup()
  client.clear()
  HTMLElement.prototype.scrollTo = originalScroll
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

async function mount(data: ResumeListItem[]) {
  const matches = (query?: string) =>
    data.filter((row) => !query || row.display_name?.includes(query))

  const page = vi
    .spyOn(catalog, 'getResumeLibraryPage')
    .mockImplementation(async (_, _filter, offset, size = 10, query) =>
      matches(query).slice(offset, offset + size),
    )

  const counts = vi
    .spyOn(catalog, 'getResumeLibraryCounts')
    .mockImplementation(async (_, query) => {
      const found = matches(query)
      const variants = found.filter((item) => item.parent_resume_id).length

      return {
        ...zero,
        all: found.length,
        roots: found.length - variants,
        variants,
        readyVariants: variants,
      }
    })

  await Promise.all([
    client.fetchInfiniteQuery(libraryQuery('owner')),
    client.fetchQuery(libraryCountsQuery('owner')),
  ])

  render(
    <MemoryRouter>
      <ResumePage />
    </MemoryRouter>,
  )

  return { page, counts }
}

const button = (name: string) => screen.getByRole('button', { name })

const idle = () => waitFor(() => expect(client.isFetching()).toBe(0))

async function click(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }))
  await idle()
}

async function refresh() {
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  await idle()
}

test('末页失败后重试读到空页，重读上一页和计数，焦点回到列表', async () => {
  const data = [...rows]
  const { page, counts } = await mount(data)

  page.mockRejectedValueOnce(Error('读取失败'))
  await click('下一页简历')
  expect(await screen.findByText('刷新失败，保留上次数据')).toBeVisible()
  expect(button('编辑测试11')).toBeVisible()
  data.shift()
  await click('重试')
  await screen.findByRole('button', { name: '编辑测试1' })
  expect(screen.queryByRole('button', { name: '编辑测试11' })).toBeNull()
  expect(screen.queryByRole('navigation', { name: '简历分页' })).toBeNull()
  expect(counts).toHaveBeenCalledTimes(2)

  expect(page.mock.calls.map((call) => call[2]).slice(0, 4)).toEqual([
    0, 10, 10, 0,
  ])

  expect(screen.getByRole('tabpanel')).toHaveFocus()
})

test('关键词命中页外的离线稿，清除后回到原来的列表', async () => {
  const { page } = await mount([...rows])

  const item = {
    ...rows[0],
    resume_id: 'local-x',
    display_name: '项目甲',
    isOffline: true,
  }

  vi.mocked(offline.getOfflineResumeLibraryIndex).mockResolvedValue({
    all: ['local-x'],
    roots: ['local-x'],
    variants: [],
    pending: [],
    variantCount: 0,
  })

  const local = vi
    .spyOn(offlineSummaries, 'getOfflineResumeSummariesByIds')
    .mockResolvedValue([item])

  const box = screen.getByRole('searchbox')

  box.focus()
  fireEvent.change(box, { target: { value: '项目甲' } })
  await screen.findByRole('tabpanel', { busy: false })
  expect(button('编辑项目甲')).toBeVisible()
  expect(local).toHaveBeenCalledExactlyOnceWith(['local-x'])
  expect(box).toHaveFocus()
  fireEvent.change(box, { target: { value: '' } })
  await waitFor(() => expect(button('编辑测试11')).toBeVisible())
  expect(page).toHaveBeenCalledTimes(2)
})

test('翻页和刷新失败保留多选，完整刷新确认原稿不存在才移除选择', async () => {
  const data = [...rows]
  const { page } = await mount(data)

  await click('多选')
  fireEvent.click(screen.getByRole('checkbox', { name: '选择测试11（云端）' }))
  await click('下一页简历')
  expect(screen.getByText('已选 1 份')).toBeVisible()
  await click('上一页简历')
  data.shift()
  page.mockRejectedValueOnce(Error('读取失败'))
  await refresh()
  expect(await screen.findByText('刷新失败，保留上次数据')).toBeVisible()
  expect(screen.getByText('已选 1 份')).toBeVisible()
  await refresh()
  await screen.findByText('已选 0 份')
  expect(button('删除')).toBeDisabled()
  expect(screen.getByText('已选 0 份')).toBeVisible()
})

test('停在第二页刷新时从完整分页缓存核销已删除的稿件，不额外取数', async () => {
  const data = [
    ...rows,
    {
      ...rows[0],
      display_name: '测试0',
      resume_id: '00000000-0000-4000-8000-000000000000',
    },
  ]

  const { page, counts } = await mount(data)

  await click('下一页简历')
  await click('多选')
  fireEvent.click(screen.getByRole('checkbox', { name: '选择测试1（云端）' }))
  expect(screen.getByText('已选 1 份')).toBeVisible()
  data.splice(10, 1)
  await refresh()

  await screen.findByText('已选 0 份')
  expect(page.mock.calls.map((call) => call[2])).toEqual([0, 10, 0, 10])
  expect(counts).toHaveBeenCalledTimes(2)
  expect(button('删除')).toBeDisabled()
  expect(screen.getByText('已选 0 份')).toBeVisible()
})

test('只读第一页或分页间出现重复稿件时保留选择，分类切换清空选择', async () => {
  const data = [...rows]
  const { page } = await mount(data)

  await click('多选')
  fireEvent.click(screen.getByRole('checkbox', { name: '选择测试11（云端）' }))
  data.push(data.shift()!)
  await refresh()
  expect(screen.getByText('已选 1 份')).toBeVisible()
  page.mockResolvedValueOnce([data[0]])
  await click('下一页简历')
  expect(screen.getByText('已选 1 份')).toBeVisible()
  await act(async () => state().setLibraryFilter('roots'))
  expect(await screen.findByRole('button', { name: '多选' })).toBeVisible()
  expect(screen.queryByRole('button', { name: '删除' })).toBeNull()
})

test('统计误报空库但刷新实际读回了稿件，不能清理仍在当前页的选择', async () => {
  const { counts } = await mount([...rows])

  await click('多选')
  fireEvent.click(screen.getByRole('checkbox', { name: '选择测试11（云端）' }))
  counts.mockResolvedValueOnce(zero)
  await refresh()

  expect(
    screen.getByRole('checkbox', { name: '选择测试11（云端）' }),
  ).toBeChecked()

  expect(button('删除')).toBeEnabled()
  expect(screen.getByText('已选 1 份')).toBeVisible()
})

test('恢复可见后刷新失败，仍可访问上次的原稿，重试成功后显示新来源', async () => {
  const data = [...rows]

  data[1] = {
    ...data[1],
    parent_resume_id: data[0].resume_id,
    derived_status: 'ready',
  }

  const { page } = await mount(data)

  vi.spyOn(catalog, 'getResumeLibraryParents').mockRejectedValue(Error('离线'))
  expect(button('来自 测试11')).toBeVisible()
  page.mockRejectedValueOnce(Error('读取失败'))
  await refresh()
  expect(await screen.findByText('刷新失败，保留上次数据')).toBeVisible()
  expect(screen.queryByText('正在读取原简历')).toBeNull()
  expect(button('来自 测试11')).toBeVisible()
  data[1] = { ...data[1], parent_resume_id: data[2].resume_id }
  await click('重试')
  await waitFor(() => expect(button('来自 测试9')).toBeVisible())
})

test.each([true, false])(
  '重试匹配数量结束时根据焦点是否仍在按钮上决定回焦（已移开 %s）',
  async (moved) => {
    const { counts, page } = await mount([...rows])
    const read = deferred<typeof zero>()

    counts
      .mockRejectedValueOnce(Error('统计失败'))
      .mockReturnValueOnce(read.promise)

    await act(async () => {
      state().setLibrarySearchInput('未命中')
      await state().setLibraryQuery('未命中')
    })

    const retry = await screen.findByRole('button', { name: '重试匹配数量' })
    const input = screen.getByRole('searchbox')

    retry.focus()
    fireEvent.click(retry)
    expect(retry).toHaveFocus()
    await waitFor(() => expect(retry).toHaveAttribute('aria-busy', 'true'))

    if (moved) input.focus()

    await act(async () => read.resolve(zero))
    await waitFor(() => expect(retry).not.toBeInTheDocument())

    expect(moved ? input : screen.getByRole('tabpanel')).toHaveFocus()
    expect(screen.queryByRole('navigation', { name: '简历分页' })).toBeNull()
    expect(page).toHaveBeenCalledTimes(2)
    expect(counts).toHaveBeenCalledTimes(3)
  },
)

test('重试匹配数量再次失败时保留焦点，按钮允许重新请求', async () => {
  const { counts } = await mount([...rows])

  counts
    .mockRejectedValueOnce(Error('统计失败'))
    .mockRejectedValueOnce(Error('仍不可用'))

  await act(async () => {
    state().setLibrarySearchInput('测试')
    await state().setLibraryQuery('测试')
  })

  const retry = await screen.findByRole('button', { name: '重试匹配数量' })

  retry.focus()
  await click('重试匹配数量')
  await waitFor(() => expect(counts).toHaveBeenCalledTimes(3))
  expect(button('重试匹配数量')).toHaveFocus()
  await click('重试匹配数量')
  await waitFor(() => expect(retry).not.toBeInTheDocument())
  expect(screen.getByRole('tabpanel')).toHaveFocus()
  expect(button('下一页简历')).toBeEnabled()
})

test('末页已没有内容，按实际结果隐藏翻页，刷新后能看到新增稿件', async () => {
  const data = [...rows]
  const { counts } = await mount(data)

  counts.mockResolvedValue({ ...zero, all: 11, roots: 11 })
  data.pop()
  await click('下一页简历')

  await waitFor(() =>
    expect(screen.queryByRole('button', { name: '下一页简历' })).toBeNull(),
  )

  data.push(rows[10])
  await refresh()
  await click('下一页简历')
  await waitFor(() => expect(button('编辑测试1')).toBeVisible())
})

test('页外原稿刷新失败可以单独重试，确认被删除后不再可点', async () => {
  const [parent, child] = rows

  const parents = vi
    .spyOn(catalog, 'getResumeLibraryParents')
    .mockRejectedValueOnce(Error('离线'))
    .mockResolvedValueOnce([parent])
    .mockResolvedValue([])

  const { page } = await mount([
    { ...child, parent_resume_id: parent.resume_id, derived_status: 'ready' },
  ])

  await click('重试读取原简历')
  await waitFor(() => expect(button('来自 测试11')).toBeVisible())
  expect(page).toHaveBeenCalledOnce()
  await refresh()
  await waitFor(() => expect(screen.getByText('找不到原简历')).toBeVisible())
  expect(parents).toHaveBeenCalledTimes(3)
})
