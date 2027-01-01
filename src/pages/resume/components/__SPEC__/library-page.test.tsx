// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { useLibrarySelection } from '../../hooks/use-library-selection'
import {
  act,
  render,
  waitFor,
  fireEvent,
  renderHook,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import {
  libraryQuery,
  libraryCountsQuery,
} from '@/modules/resume/library/store/library/queries'
import type { ResumeListItem } from '@/modules/resume/contracts/catalog'

function seedPage(items: ResumeListItem[]) {
  const initial = { cloud: null, local: null, rest: [] }

  client.setQueryData(libraryQuery(null).queryKey, {
    pages: [{ items, next: initial }],
    pageParams: [initial],
  })

  client.setQueryData(libraryCountsQuery(null).queryKey, {
    all: items.length,
    offline: items.length,
    cloud: 0,
    local: items.length,
    roots: items.length,
    readyVariants: 0,
    pending: items.filter((x) => x.derived_status === 'failed').length,
  })
}

import library from '@/modules/resume/library/store'
import user from '@/modules/identity/store'
import * as creation from '@/modules/resume/creation/components/deferred-creation'
import ResumePage from '../library-page'

const originalScroll = HTMLElement.prototype.scrollTo

afterEach(() => {
  HTMLElement.prototype.scrollTo = originalScroll
  user.getState().setCurrentUser(null)
  vi.restoreAllMocks()
  client.clear()
  library.setState(library.getInitialState())
})

test.each(['搜索', '全部', '多选'])(
  '删空最后一份时%s入口消失，将焦点留在引导区',
  async (target) => {
    HTMLElement.prototype.scrollTo = vi.fn()
    user.getState().setCurrentUser(null)

    seedPage([
      {
        type: 'default',
        resume_id: 'local-a',
        created_at: '2026-12-01',
        isOffline: true,
      },
    ])

    const page = render(
      <MemoryRouter>
        <ResumePage />
      </MemoryRouter>,
    )

    const focus =
      target === '搜索'
        ? page.getByRole('searchbox')
        : target === '全部'
          ? page.getByRole('tab', { name: '全部' })
          : page.getByRole('button', { name: '多选' })

    if (target === '多选') {
      fireEvent.click(focus)
      page.getByRole('button', { name: '取消' }).focus()
    } else focus.focus()

    act(() => seedPage([]))

    await waitFor(() =>
      expect(
        page.getByRole('region', { name: '创建第一份简历' }),
      ).toHaveFocus(),
    )

    page.unmount()
  },
)

test('多选跨页保留，同步回执只清理已消失的来源，不能自动勾选云端副本', () => {
  const row = {
    type: 'default' as const,
    display_name: '同名',
    created_at: '2026-12-01',
    isOffline: true,
  }

  const rows = ['local-a', 'local-b', 'local-c'].map((resume_id) => ({
    ...row,
    resume_id,
  }))

  const { result, unmount } = renderHook(() =>
    useLibrarySelection({ current: null }),
  )

  act(() => result.current.toggleMode())
  act(() => result.current.toggle(rows, true))

  act(() =>
    library.setState({
      libraryPage: 2,
      isSyncing: true,
      syncingIds: new Set(['local-a', 'local-b']),
    }),
  )

  expect(result.current.selection?.size).toBe(3)

  act(() => {
    library.getState().removeSyncedResumes(['local-a'])

    library.setState({
      isSyncing: false,
      syncingIds: new Set(),
    })
  })

  expect([...result.current.selection!.keys()]).toEqual(['local-b', 'local-c'])
  act(() => result.current.toggleMode())
  act(() => result.current.toggleMode())
  expect(result.current.selection?.size).toBe(0)
  unmount()
})

test('输入尚未提交时旧页不能开启多选，清空后保留上次条目', () => {
  HTMLElement.prototype.scrollTo = vi.fn()
  user.getState().setCurrentUser(null)

  seedPage([
    {
      type: 'default',
      resume_id: 'local-a',
      isOffline: true,
      created_at: '2026-12-01',
    },
  ])

  const page = render(
    <MemoryRouter>
      <ResumePage />
    </MemoryRouter>,
  )

  const input = page.getByRole('searchbox')
  const select = page.getByRole('button', { name: '多选' })

  expect(select).toBeEnabled()
  fireEvent.compositionStart(input)
  fireEvent.change(input, { target: { value: 'gong' } })
  expect(select).toBeDisabled()
  fireEvent.change(input, { target: { value: '' } })
  fireEvent.compositionEnd(input)
  expect(select).toBeEnabled()
  page.unmount()
})

test('同步正在选中的本地稿时暂停删除，成功清理后同名云端稿不入选', () => {
  HTMLElement.prototype.scrollTo = vi.fn()
  user.getState().setCurrentUser(null)

  const source = {
    type: 'default' as const,
    resume_id: 'local-a',
    isOffline: true,
    created_at: '2026-12-01',
    display_name: '投递',
  }

  seedPage([source])

  const page = render(
    <MemoryRouter>
      <ResumePage />
    </MemoryRouter>,
  )

  fireEvent.click(page.getByRole('button', { name: '多选' }))
  fireEvent.click(page.getByRole('checkbox', { name: '全选本页' }))

  const remove = page.getByRole('button', { name: '删除' })

  expect(remove).toBeEnabled()

  act(() =>
    library.setState({ isSyncing: true, syncingIds: new Set(['local-a']) }),
  )

  expect(remove).toBeDisabled()

  act(() => {
    library.getState().removeSyncedResumes(['local-a'])

    library.setState({
      isSyncing: false,
      syncingIds: new Set(),
    })
  })

  expect(remove).toBeDisabled()
  expect(page.getByText('已选 0 份')).toBeVisible()
  expect(page.getByRole('checkbox', { name: '全选本页' })).not.toBeChecked()
  page.unmount()
})

test('混合多选时仍可删除空闲稿件，确认只包含未同步的稿件', () => {
  HTMLElement.prototype.scrollTo = vi.fn()
  user.getState().setCurrentUser(null)

  const source = {
    type: 'default' as const,
    resume_id: 'local-a',
    isOffline: true,
    created_at: '2026-12-01',
    display_name: '同步中稿件',
  }

  const other = { ...source, resume_id: 'local-b', display_name: '可删除稿件' }

  seedPage([source, other])

  const page = render(
    <MemoryRouter>
      <ResumePage />
    </MemoryRouter>,
  )

  fireEvent.click(page.getByRole('button', { name: '多选' }))
  fireEvent.click(page.getByRole('checkbox', { name: '全选本页' }))

  act(() =>
    library.setState({ isSyncing: true, syncingIds: new Set(['local-a']) }),
  )

  const remove = page.getByRole('button', { name: '删除' })

  expect(remove).toBeEnabled()
  page.unmount()

  const { result, unmount } = renderHook(() =>
    useLibrarySelection({ current: null }),
  )

  act(() => result.current.toggleMode())
  act(() => result.current.toggle([source, other], true))
  act(() => result.current.setOpen(true))
  expect(result.current.rows.map((item) => item.resume_id)).toEqual(['local-b'])
  unmount()
})

test('仅有失败草稿时不提供新建改写入口，有可用副本后恢复', async () => {
  HTMLElement.prototype.scrollTo = vi.fn()
  user.getState().setCurrentUser(null)

  const failed = {
    type: 'default' as const,
    resume_id: 'local-failed',
    created_at: '2026-12-01',
    isOffline: true,
    derived_status: 'failed' as const,
  }

  seedPage([failed])

  const options = vi.spyOn(creation, 'default').mockImplementation(() => <></>)

  const view = render(
    <MemoryRouter>
      <ResumePage />
    </MemoryRouter>,
  )

  expect(options.mock.lastCall?.[0].hasResumes).toBe(false)

  act(() => seedPage([{ ...failed, derived_status: 'ready' }]))

  await waitFor(() => expect(options.mock.lastCall?.[0].hasResumes).toBe(true))
  view.unmount()
})
