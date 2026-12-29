// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { useExperiencePageStore as store } from '../../../store'
import { useExperienceNavigation } from '../../../hooks/use-experience-navigation'
import ReadingView from '../../reading-view'
import ExperienceLibrary from '..'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  retry: vi.fn(),
  reduced: vi.fn(() => true),
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: api.reduced,
}))

vi.mock('@/modules/experience/flows/library/use-source-list', () => ({
  useSourceList: api.list,
}))

vi.mock('@/modules/experience/flows/upload/deferred-dialog', () => ({
  DeferredExperienceUploadDialog: { preload: vi.fn() },
}))

vi.mock('../../source-detail', () => ({
  default: ({ sourceId }: { sourceId: string }) => <div>正文 {sourceId}</div>,
}))

vi.mock('@/modules/experience/flows/sources', async () => ({
  useExperienceSourcesStore: (await import('zustand')).create(() => ({
    pages: {},
    stalePages: {},
    metadata: {},
    generation: 1,
  })),
}))

const item = (id: string) => ({
  id,
  name: id,
  kind: 'paste',
  status: 'ready',
  createdAt: '2025-02-12T10:00:00',
  updatedAt: '2025-02-12T10:00:00',
  currentVersionId: 'v1',
  previewText: '档案摘要',
})

const response = (ids: string[], total = ids.length, hasMore = false) => ({
  page: { items: ids.map(item), total, hasMore },
  loading: false,
  error: null,
  retry: api.retry,
})

const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  api.list.mockReturnValue(response(['甲', '乙']))

  if (!globalThis.CSS?.escape)
    vi.stubGlobal('CSS', { ...globalThis.CSS, escape: (text: string) => text })
})

afterEach(() => {
  cleanup()
  store.setState(store.getInitialState())
  api.reduced.mockReturnValue(true)
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('翻页后回到顶部并聚焦新首条，末页被清空时回退到最后有效页', () => {
  const ref = { current: null as HTMLDivElement | null }

  api.list.mockImplementation((_, offset) =>
    offset === 0 ? response(['甲'], 11, true) : response(['末条'], 11),
  )

  const { rerender } = render(<ExperienceLibrary scrollRef={ref} />)

  ref.current!.scrollTop = 50
  expect(button('上一页')).toBeDisabled()
  fireEvent.click(button('下一页'))
  expect(store.getState().offset).toBe(10)
  expect(ref.current?.scrollTop).toBe(0)
  expect(button('打开末条')).toHaveFocus()
  expect(button('下一页')).toBeDisabled()
  fireEvent.click(button('上一页'))
  expect(store.getState().offset).toBe(0)
  fireEvent.click(button('下一页'))

  api.list.mockImplementation((_, offset) =>
    offset === 0 ? response(['甲'], 10) : response([], 10),
  )

  rerender(<ExperienceLibrary scrollRef={ref} />)
  expect(store.getState().offset).toBe(0)
  expect(button('打开甲')).toBeEnabled()
})

it('读取失败时保留旧记录、禁用旧操作，点击重试后恢复', () => {
  const view = <ExperienceLibrary scrollRef={{ current: null }} />
  const { rerender } = render(view)

  api.list.mockReturnValue({
    page: undefined,
    loading: false,
    error: '加载失败',
    retry: api.retry,
  })

  rerender(<ExperienceLibrary scrollRef={{ current: null }} />)

  expect(screen.getByRole('alert')).toHaveTextContent(
    '加载失败 下面保留上次读取的结果。',
  )

  expect(button('打开甲')).toBeDisabled()
  expect(screen.getByText('上次读取到 2 份资料')).toBeInTheDocument()
  fireEvent.click(button('重新读取'))
  expect(api.retry).toHaveBeenCalledOnce()
  api.list.mockReturnValue(response(['甲']))
  rerender(<ExperienceLibrary scrollRef={{ current: null }} />)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(button('打开甲')).toBeEnabled()
})

it('搜索等待时阻止旧结果操作，无匹配时可清除筛选并回焦全部标签', async () => {
  api.list.mockImplementation((query) =>
    query ? response([]) : response(['甲']),
  )

  render(<ExperienceLibrary scrollRef={{ current: null }} />)

  fireEvent.change(screen.getByLabelText('搜索资料名称'), {
    target: { value: '不存在' },
  })

  expect(button('打开甲')).toBeDisabled()
  expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-busy', 'true')
  fireEvent.click(await screen.findByRole('button', { name: '清除筛选' }))

  expect(store.getState()).toMatchObject({
    query: '',
    filter: 'all',
    offset: 0,
  })

  expect(document.querySelector('[data-experience-all]')).toHaveFocus()
  await waitFor(() => expect(button('打开甲')).toBeEnabled())
})

it('批量选择、切换本页和清空时同步已选数量，取消删除保留选择', async () => {
  render(<ExperienceLibrary scrollRef={{ current: null }} />)
  fireEvent.click(button('批量选择'))
  fireEvent.click(button('选择甲'))

  const all = screen.getByRole('checkbox', { name: '全选本页' })

  expect(all).toBePartiallyChecked()
  fireEvent.click(all)
  expect(screen.getByText('已选 2 份')).toBeInTheDocument()
  fireEvent.click(button('删除所选'))

  expect(await screen.findByRole('alertdialog')).toHaveTextContent(
    '删除这 2 份资料？',
  )

  fireEvent.click(button('取消'))
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  expect(all).toBeChecked()
  fireEvent.click(button('清空'))
  expect(button('删除所选')).toBeDisabled()
  expect(store.getState().selectedSources).toEqual([])
})

function Panels() {
  const { libraryRef, hostRef, detailRef, scrollRef, backRef, finishExit } =
    useExperienceNavigation()

  const location = useLocation()

  return (
    <div tabIndex={-1} data-testid='host' ref={hostRef}>
      <div ref={libraryRef} data-testid='archive'>
        <ExperienceLibrary scrollRef={scrollRef} />
      </div>
      <div ref={detailRef} data-testid='reader'>
        <ReadingView backRef={backRef} />
      </div>
      <button onClick={finishExit}>过渡结束</button>
      <output>{location.pathname + location.search}</output>
    </div>
  )
}

it('从带参数的阅读页返回时移除地址参数、恢复列表滚动和来源焦点', () => {
  render(
    <MemoryRouter initialEntries={['/experience?source=old']}>
      <Panels />
    </MemoryRouter>,
  )

  const list = screen.getByRole('tabpanel')

  list.scrollTop = 75

  const source = button('打开甲')

  source.focus()
  fireEvent.click(source)
  expect(screen.getByTestId('archive')).toHaveAttribute('aria-hidden', 'true')
  expect(button('返回资料库')).toHaveFocus()
  list.scrollTop = 0
  fireEvent.click(button('返回资料库'))
  expect(screen.getByText('/experience')).toBeInTheDocument()
  expect(source).toHaveFocus()
  expect(list.scrollTop).toBe(75)
  expect(screen.getByTestId('reader')).toHaveAttribute('aria-hidden', 'true')
})

it('过渡中两个面板都不可交互，返回时若来源已不在列表则聚焦上传', () => {
  api.reduced.mockReturnValue(false)

  render(
    <MemoryRouter>
      <Panels />
    </MemoryRouter>,
  )

  const item = button('打开甲')

  item.focus()
  fireEvent.click(item)
  expect(screen.getByTestId('host')).toHaveFocus()
  expect(screen.getByTestId('archive').inert).toBe(true)
  expect(screen.getByTestId('reader').inert).toBe(true)
  fireEvent.click(button('过渡结束'))
  expect(button('返回资料库')).toHaveFocus()
  act(() => store.setState({ sourceId: '不存在' }))
  fireEvent.click(button('返回资料库'))
  fireEvent.click(button('过渡结束'))
  expect(document.querySelector('[data-experience-upload]')).toHaveFocus()
})
