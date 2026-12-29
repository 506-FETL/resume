// @vitest-environment jsdom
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
  vi.spyOn(events, 'subscribeToResumeConfigUpdates').mockResolvedValue(vi.fn())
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

  await state().loadLibraryPage()

  render(
    <MemoryRouter>
      <ResumePage />
    </MemoryRouter>,
  )

  return { page, counts }
}

const button = (name: string) => screen.getByRole('button', { name })

const click = (name: string) =>
  act(async () => {
    fireEvent.click(button(name))
  })

const refresh = () =>
  act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })

test('末页失败后重试读到空页，重新核对数量和前一页，旧分页不能再用', async () => {
  const data = [...rows]
  const { page, counts } = await mount(data)

  page.mockRejectedValueOnce(Error('读取失败'))
  await click('下一页简历')
  expect(state().libraryFailedPage).toBe(2)
  data.shift()
  await click('重试')

  expect(state()).toMatchObject({
    libraryError: null,
    libraryPage: 1,
    libraryTotal: 10,
    libraryItems: data,
    libraryHasNextPage: false,
  })

  expect(screen.queryByRole('navigation', { name: '简历分页' })).toBeNull()
  expect(counts).toHaveBeenCalledTimes(2)
  expect(page.mock.calls.map((call) => call[2])).toEqual([0, 10, 10, 0])
  expect(screen.getByRole('tabpanel')).toHaveFocus()
})

test.each([false, true])(
  '另一窗口删除本机搜索末页后回到上一页，不再探测旧索引（再次读到旧索引 %s）',
  async (staleAgain) => {
    const data = rows.map((row, index) => ({
      ...row,
      resume_id: 'local-' + index,
      display_name: '同名简历',
      isOffline: true,
    }))

    const ids = data.map((row) => row.resume_id)
    const groups = vi.mocked(offline.getOfflineResumeLibraryGroups)

    vi.mocked(offline.getOfflineResumeLibraryIndex).mockRestore()

    vi.mocked(offline.getOrderedOfflineResumeIds).mockResolvedValue(
      ids.slice(0, 10),
    )

    groups.mockImplementation(async () => ({
      counts: { ...zero, all: data.length, roots: data.length },
      parents: new Set(),
      ready: new Set(),
      pending: new Set(),
    }))

    const search = vi
      .spyOn(offline, 'createOfflineResumeSearch')
      .mockImplementation(() => {
        const snapshot = ids.slice()

        return async () => snapshot
      })

    const summaries = vi
      .spyOn(offlineSummaries, 'getOfflineResumeSummariesByIds')
      .mockImplementation(async (keys) =>
        data.filter((row) => keys.includes(row.resume_id)),
      )

    const { counts } = await mount([])

    await act(async () => {
      state().setLibrarySearchInput('同名')
      await state().setLibraryQuery('同名')
    })

    expect(state().libraryTotal).toBe(11)
    expect(search).toHaveBeenCalledOnce()
    expect(groups).toHaveBeenCalledOnce()
    data.pop()

    if (!staleAgain) ids.pop()

    await click('下一页简历')

    if (staleAgain) {
      expect(state().libraryFailedPage).toBeNull()
      expect(state().libraryItems).toEqual(data)
      expect(search).toHaveBeenCalledTimes(2)
      expect(groups).toHaveBeenCalledTimes(2)
      ids.pop()

      await act(async () => {
        await state().refreshLibrary()
      })
    }

    expect(state()).toMatchObject({
      libraryQuery: '同名',
      libraryError: null,
      libraryFailedPage: null,
      libraryPage: 1,
      libraryTotal: 10,
      librarySearchCounts: { all: 10, local: 10 },
      libraryCounts: { all: 10, local: 10 },
      libraryItems: data,
      libraryHasNextPage: false,
    })

    expect(search).toHaveBeenCalledTimes(staleAgain ? 3 : 2)
    expect(groups).toHaveBeenCalledTimes(staleAgain ? 3 : 2)

    expect(counts.mock.calls.map((call) => call[1])).toEqual(
      staleAgain
        ? ['', '同名', '', '同名', '', '同名']
        : ['', '同名', '', '同名'],
    )

    expect(summaries.mock.calls.map(([keys]) => keys.length)).toEqual(
      staleAgain ? [10, 10, 1, 10, 10] : [10, 10, 1, 10],
    )

    await act(async () => {
      state().setLibrarySearchInput('')
      await state().setLibraryQuery('')
    })

    expect(state()).toMatchObject({ libraryTotal: 10, libraryItems: data })
    expect(screen.queryByRole('navigation', { name: '简历分页' })).toBeNull()
  },
)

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
  expect(state().libraryError).toBe('读取失败')
  expect(screen.getByText('已选 1 份')).toBeVisible()
  await refresh()
  expect(state().libraryItems).toEqual(data)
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

  expect(state()).toMatchObject({
    libraryPage: 2,
    libraryTotal: 11,
    libraryItems: [data[10]],
  })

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
  expect(button('多选')).toBeVisible()
  expect(screen.queryByRole('button', { name: '删除' })).toBeNull()
})

test('统计误报空库但刷新实际读回了稿件，不能清理仍在当前页的选择', async () => {
  const { counts } = await mount([...rows])

  await click('多选')
  fireEvent.click(screen.getByRole('checkbox', { name: '选择测试11（云端）' }))
  counts.mockResolvedValueOnce(zero)
  await refresh()
  expect(state().libraryItems[0]).toEqual(rows[0])
  expect(button('删除')).toBeEnabled()
  expect(screen.getByText('已选 1 份')).toBeVisible()
})

test('翻页重试退回首页时以完整新列表核对原稿，已删除的来源不再可点', async () => {
  const data = [...rows]

  data[1] = {
    ...data[1],
    parent_resume_id: data[10].resume_id,
    derived_status: 'ready',
  }

  const parents = vi
    .spyOn(catalog, 'getResumeLibraryParents')
    .mockResolvedValueOnce([data[10]])
    .mockResolvedValueOnce([])

  const { page } = await mount(data)

  await waitFor(() => expect(button('来自 测试1')).toBeVisible())
  page.mockRejectedValueOnce(Error('读取失败'))
  await click('下一页简历')
  data.pop()
  await click('重试')
  expect(state().libraryParents[rows[10].resume_id]).toBeNull()
  expect(await screen.findByText('找不到原简历')).toBeInTheDocument()
  expect(parents).toHaveBeenCalledTimes(1)
})

test('搜索末页回退时单独重读条件外的来源，旧来源请求后到也不覆盖新结果', async () => {
  const parent = { ...rows[10], display_name: '旧原稿' }

  const data = [
    ...rows.slice(0, 10),
    { ...rows[10], resume_id: '00000000-0000-4000-8000-000000000012' },
    parent,
  ]

  const old = deferred<ResumeListItem[]>()
  const fresh = deferred<ResumeListItem[]>()

  data[1] = {
    ...data[1],
    parent_resume_id: parent.resume_id,
    derived_status: 'ready',
  }

  const parents = vi
    .spyOn(catalog, 'getResumeLibraryParents')
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(fresh.promise)

  await mount(data)
  await waitFor(() => expect(parents).toHaveBeenCalledTimes(1))

  await act(async () => {
    state().setLibrarySearchInput('测试')
    await state().setLibraryQuery('测试')
  })

  data.splice(10, 1)
  await click('下一页简历')
  await waitFor(() => expect(parents).toHaveBeenCalledTimes(2))
  await act(async () => old.resolve([parent]))
  expect(state().libraryParents[parent.resume_id]).toBeUndefined()
  await act(async () => fresh.resolve([{ ...parent, display_name: '新原稿' }]))

  expect(
    await screen.findByRole('button', { name: '来自 新原稿' }),
  ).toBeInTheDocument()
})

test('恢复可见后刷新失败，仍可访问上次的原稿，重试成功后显示新来源', async () => {
  const data = [...rows]

  data[1] = {
    ...data[1],
    parent_resume_id: data[0].resume_id,
    derived_status: 'ready',
  }

  const { page } = await mount(data)

  expect(button('来自 测试11')).toBeVisible()
  page.mockRejectedValueOnce(Error('读取失败'))
  await refresh()
  expect(state().libraryError).toBe('读取失败')
  expect(screen.queryByText('正在读取原简历')).toBeNull()
  expect(button('来自 测试11')).toBeVisible()
  data[1] = { ...data[1], parent_resume_id: data[2].resume_id }
  await click('重试')
  expect(button('来自 测试9')).toBeVisible()
})

test('页外来源只为失败的旧列表保留，同一来源重读确认已删除后不再展示', async () => {
  const data = [...rows]

  data[1] = {
    ...data[1],
    parent_resume_id: data[10].resume_id,
    derived_status: 'ready',
  }

  const parents = vi
    .spyOn(catalog, 'getResumeLibraryParents')
    .mockResolvedValueOnce([data[10]])
    .mockResolvedValueOnce([])

  const { page } = await mount(data)

  await waitFor(() => expect(button('来自 测试1')).toBeVisible())
  page.mockRejectedValueOnce(Error('读取失败'))
  await refresh()
  expect(button('来自 测试1')).toBeVisible()
  data.pop()
  await click('重试')
  expect(await screen.findByText('找不到原简历')).toBeInTheDocument()
  expect(parents).toHaveBeenCalledTimes(2)
})

test('原简历尚在读取时刷新失败，可以单独重试来源，不接受旧请求的迟到结果', async () => {
  const data = [...rows]
  const delayed = deferred<ResumeListItem[]>()

  data[1] = {
    ...data[1],
    parent_resume_id: data[10].resume_id,
    derived_status: 'ready',
  }

  const parents = vi
    .spyOn(catalog, 'getResumeLibraryParents')
    .mockReturnValueOnce(delayed.promise)
    .mockResolvedValueOnce([data[10]])

  const { page } = await mount(data)

  await waitFor(() => expect(parents).toHaveBeenCalledTimes(1))

  page.mockRejectedValueOnce(Error('读取失败'))
  await refresh()
  await screen.findByRole('button', { name: '重试读取原简历' })
  await click('重试读取原简历')
  await waitFor(() => expect(parents).toHaveBeenCalledTimes(2))
  await act(async () => delayed.resolve([]))

  expect(
    await screen.findByRole('button', { name: '来自 测试1' }),
  ).toBeInTheDocument()

  expect(page).toHaveBeenCalledTimes(2)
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

    const retry = button('重试匹配数量')
    const input = screen.getByRole('searchbox')

    retry.focus()
    fireEvent.click(retry)
    expect(retry).toHaveFocus()
    expect(retry).toHaveAttribute('aria-busy', 'true')

    if (moved) input.focus()

    await act(async () => read.resolve(zero))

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

  button('重试匹配数量').focus()
  await click('重试匹配数量')
  expect(state().librarySearchCountError).toBe('仍不可用')
  expect(button('重试匹配数量')).toHaveFocus()
  await click('重试匹配数量')
  expect(screen.getByRole('tabpanel')).toHaveFocus()
  expect(button('下一页简历')).toBeEnabled()
})

test('末页消失时按实际页数翻页，刷新后可以看到新增简历', async () => {
  const data = [...rows]
  const { page, counts } = await mount(data)

  counts.mockResolvedValue({ ...zero, all: 11, roots: 11 })
  data.pop()
  await click('下一页简历')
  expect(state().libraryPage).toBe(1)
  expect(state().libraryTotal).toBe(10)
  expect(screen.queryByRole('button', { name: '下一页简历' })).toBeNull()
  expect(page.mock.calls.map((call) => call[2])).toEqual([0, 10, 0])

  await act(async () => {
    state().setFilterMode('roots')
    await state().loadLibraryPage(1)
  })

  expect(state().libraryTotal).toBe(10)
  expect(screen.queryByRole('button', { name: '下一页简历' })).toBeNull()
  expect(page).toHaveBeenCalledTimes(3)

  data.push(rows[10])
  await refresh()
  await click('下一页简历')
  expect(state().libraryItems).toEqual([rows[10]])
})
