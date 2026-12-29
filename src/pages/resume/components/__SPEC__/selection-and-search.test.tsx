// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import { create } from 'zustand'
import { useLibrarySelection } from '../../hooks/use-library-selection'
import { RESUME_SEARCH_DELAY_MS } from '../../const'
import LibrarySearch from '../library-search'

const remove = vi.fn()
const query = vi.fn()

const store = create<{
  libraryGeneration: number
  librarySearchInput: string
  libraryQuery: string
  filterMode: string
  syncingIds: Set<string>
  deleteResumes: typeof remove
  setLibraryQuery: typeof query
  setLibrarySearchInput: (value: string) => void
}>((set) => ({
  libraryGeneration: 1,
  librarySearchInput: '',
  libraryQuery: '',
  filterMode: 'all',
  syncingIds: new Set(),
  deleteResumes: remove,
  setLibraryQuery: query,
  setLibrarySearchInput: (librarySearchInput) => set({ librarySearchInput }),
}))

vi.mock('@/modules/resume/library/store', () => ({
  get default() {
    return store
  },
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: { getState: () => ({ resumeId: null }) },
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const targets = ['a', 'b'].map((id) => ({ id, revision: '2026-12-01' }))

beforeEach(() => {
  vi.resetAllMocks()
  store.setState(store.getInitialState())
})

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

function selected() {
  const results = document.createElement('div')

  results.tabIndex = -1
  document.body.append(results)

  const { result } = renderHook(() => useLibrarySelection({ current: results }))

  const rows = ['a', 'b'].map((resume_id) => ({
    resume_id,
    type: 'default' as const,
    display_name: resume_id,
    created_at: '2026-12-01',
  }))

  act(() => result.current.toggleMode())
  act(() => result.current.toggle(rows, true))
  act(() => result.current.setOpen(true))

  return { result, results }
}

test('跨页删除只保留未成功的条目，确认后焦点回到结果列表', async () => {
  const { result, results } = selected()

  expect(result.current.rows.map((row) => row.resume_id)).toEqual(['a', 'b'])
  remove.mockResolvedValueOnce({ removed: ['a'], unknown: ['b'], busy: [] })
  await act(() => result.current.confirm(targets))
  expect(remove).toHaveBeenCalledWith(targets)
  expect(Array.from(result.current.selection!.keys())).toEqual(['b'])
  act(() => result.current.restoreFocus())
  expect(results).toHaveFocus()
  expect(result.current.rows).toEqual([])
  act(() => store.setState({ libraryQuery: '切换条件' }))
  expect(result.current.selection).toBeNull()
})

test('删除结果未知时保留选择与确认框，切换账户后清理', async () => {
  const { result } = selected()

  remove.mockRejectedValueOnce(Error('offline'))
  await act(() => result.current.confirm(targets))
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('无法确认'))
  expect(result.current.selection?.size).toBe(2)
  expect(result.current.open).toBe(true)
  expect(result.current.busy).toBe(false)
  act(() => store.setState({ libraryGeneration: 2 }))
  expect(result.current.open).toBe(false)
  expect(result.current.rows).toHaveLength(0)
})

test('中文输入组合期间不发中间查询，清空后立即重置并聚焦搜索框', () => {
  vi.useFakeTimers()
  render(<LibrarySearch disabled={false} />)

  const input = screen.getByRole('searchbox')

  query.mockClear()
  fireEvent.compositionStart(input)
  fireEvent.change(input, { target: { value: 'qian' } })
  act(() => vi.advanceTimersByTime(RESUME_SEARCH_DELAY_MS))
  expect(query).not.toHaveBeenCalled()
  fireEvent.change(input, { target: { value: '前端' } })
  fireEvent.compositionEnd(input)
  act(() => vi.advanceTimersByTime(RESUME_SEARCH_DELAY_MS))
  expect(query.mock.calls).toEqual([['前端']])
  fireEvent.click(screen.getByRole('button', { name: '清空搜索' }))
  expect(query).toHaveBeenLastCalledWith('')
  expect(input).toHaveFocus()
  expect(input).toHaveValue('')
})
