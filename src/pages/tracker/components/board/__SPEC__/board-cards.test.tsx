// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CrossListDragProvider } from '@/components/ui/cross-list-drag'
import { followUpPeriod } from '@/modules/tracker/contracts/follow-up'
import { BoardCardActions } from '@/pages/tracker/components/board/card-actions'
import { ColumnCard } from '@/pages/tracker/components/board/column-card'
import { BoardColumnDropArea } from '@/pages/tracker/components/board/column-drop-area'
import { ColumnHeader } from '@/pages/tracker/components/board/column-header'
import { useAddJob } from '@/pages/tracker/components/drawer/add-job/use-add-job'
import store from '@/pages/tracker/store'
import { job } from '../../../__SPEC__/board-fixture'

const saved = [job('A'), job('B'), job('C')]
const applied = [job('D', 'applied')]

function cards(onMove = vi.fn(), rows = saved) {
  const columns = {
    saved: rows,
    applied,
    assessment: [],
    screen: [],
    written: [],
    interview: [],
    offer: [],
    rejected: [],
  }

  return (
    <BoardCardActions columns={columns} onMove={onMove}>
      {[...rows, ...applied].map((item) => (
        <ColumnCard key={item.id} job={item} />
      ))}
      <ColumnCard job={rows[0]} overlay />
    </BoardCardActions>
  )
}

beforeEach(() => {
  store.setState({ queryPeriod: followUpPeriod(new Date()) })
})

afterEach(() => {
  cleanup()
  store.setState(store.getInitialState(), true)
})

test('勾选进入批量，Shift 只选当前列的连续区间，顺序更改后按新位置选', () => {
  const openJobDrawer = vi.fn()

  store.setState({ openJobDrawer })

  const { rerender } = render(cards())

  const check = (id: string) =>
    screen.getByRole('checkbox', { name: '选择 公司' + id + ' 测试工程师' })

  expect(screen.getAllByRole('checkbox')).toHaveLength(4)
  expect(screen.getAllByRole('button', { name: /^更多操作/ })).toHaveLength(4)
  fireEvent.click(check('C'))
  expect(store.getState().isSelectMode).toBe(true)
  fireEvent.click(check('A'), { shiftKey: true })
  expect(store.getState().selectedIds).toEqual(new Set(['A', 'B', 'C']))
  fireEvent.click(check('D'), { shiftKey: true })
  expect(store.getState().selectedIds).toEqual(new Set(['A', 'B', 'C', 'D']))

  act(() => store.getState().exitSelectMode())
  fireEvent.click(check('C'))
  rerender(cards(vi.fn(), [saved[1], saved[0], saved[2]]))
  fireEvent.keyDown(check('A'), { key: ' ', shiftKey: true })
  expect(store.getState().selectedIds).toEqual(new Set(['A', 'C']))
  expect(openJobDrawer).not.toHaveBeenCalled()
})

test('列内新增预选对应阶段，取消后不污染页头默认阶段和转岗来源', () => {
  store.setState({ jobs: saved })

  const { result } = renderHook(() => useAddJob())

  render(<ColumnHeader status='screen' count={1} onCollapse={vi.fn()} />)

  const add = screen.getByRole('button', { name: '在筛选中新增职位' })

  fireEvent.click(add)
  expect(add).toHaveFocus()
  expect(result.current.formData.status).toBe('screen')
  act(() => result.current.handleChange('position', '未提交岗位'))
  act(() => result.current.handleCancel())
  act(() => store.getState().openAddDrawer())

  expect(result.current.formData).toMatchObject({
    status: 'saved',
    position: '',
  })

  act(() => result.current.handleCancel())
  act(() => store.getState().openAddDrawer(saved[0]))

  expect(result.current.formData).toMatchObject({
    status: 'saved',
    referred_from_job_id: 'A',
    company: '公司A',
  })
})

test('空列快速新增沿用本列阶段，归档、多选和待加载时不展示入口', async () => {
  const user = userEvent.setup()

  render(
    <CrossListDragProvider onDrop={vi.fn()} renderOverlay={() => null}>
      <BoardColumnDropArea status='assessment' jobs={[]} reduceMotion />
    </CrossListDragProvider>,
  )

  const add = screen.getByRole('button', { name: '快速新增测评中职位' })

  add.focus()
  await user.keyboard('{Enter}')
  expect(store.getState().quickAdd).toBe(true)
  expect(store.getState().addInitialStatus).toBe('assessment')
  expect(add).toHaveClass('hidden')
  act(() => store.getState().closeAddDrawer())
  expect(add).not.toHaveClass('hidden')

  act(() => store.setState({ showArchived: true }))
  expect(add).toHaveClass('hidden')
  act(() => store.setState({ showArchived: false, isSelectMode: true }))
  expect(add).toHaveClass('hidden')
  act(() => store.setState({ isSelectMode: false, loading: true }))
  expect(add).toHaveClass('hidden')
})

test('菜单移动走看板的确认入口，取消删除回到原按钮且不打开详情', async () => {
  const user = userEvent.setup()
  const openJobDrawer = vi.fn()
  const deleteJob = vi.fn()
  const move = vi.fn()

  store.setState({ openJobDrawer, deleteJob })

  render(cards(move))

  const trigger = screen.getByRole('button', { name: /更多操作：公司A/ })

  await user.click(trigger)
  await user.click(await screen.findByRole('menuitem', { name: '移动到' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: '已录用' }))
  await waitFor(() => expect(move).toHaveBeenCalledWith('A', 'offer'))
  await user.click(trigger)
  await user.click(await screen.findByRole('menuitem', { name: '删除' }))
  expect(await screen.findByRole('alertdialog')).toHaveTextContent('公司A')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(trigger).toHaveFocus())
  expect(deleteJob).not.toHaveBeenCalled()
  expect(openJobDrawer).not.toHaveBeenCalled()
})

test('键盘移动和归档只提交当前职位，卡片离开后回焦列头', async () => {
  const user = userEvent.setup()
  const move = vi.fn().mockResolvedValue(undefined)
  const saveJobFields = vi.fn().mockResolvedValue(undefined)

  store.setState({ saveJobFields })

  render(
    <div data-stage-column='saved'>
      <ColumnHeader status='saved' count={3} onCollapse={vi.fn()} />
      {cards(move)}
    </div>,
  )

  const header = screen.getByRole('button', { name: '已保存列操作' })
  const trigger = screen.getByRole('button', { name: /更多操作：公司A/ })

  trigger.focus()
  await user.keyboard('{Enter}')

  await waitFor(() =>
    expect(screen.getByRole('menuitem', { name: '移动到' })).toHaveFocus(),
  )

  await user.keyboard('{ArrowRight}')

  await waitFor(() =>
    expect(screen.getByRole('menuitem', { name: '已投递' })).toHaveFocus(),
  )

  await user.keyboard('{ArrowDown}{Enter}')
  await waitFor(() => expect(header).toHaveFocus())
  expect(move).toHaveBeenCalledExactlyOnceWith('A', 'assessment')
  expect(saveJobFields).not.toHaveBeenCalled()

  await user.click(trigger)
  await user.click(await screen.findByRole('menuitem', { name: '归档' }))
  await waitFor(() => expect(header).toHaveFocus())

  expect(saveJobFields).toHaveBeenCalledExactlyOnceWith(
    'A',
    { archived: true },
    saved[0],
  )
})

test('列头选择保留已勾选的其他列，菜单退出后才收起列', async () => {
  const user = userEvent.setup()
  const onCollapse = vi.fn()
  const loadBoardColumn = vi.fn().mockResolvedValue(undefined)
  const jobs = [...saved, ...applied]

  store.setState({
    jobs,
    viewJobIds: new Set(jobs.map((item) => item.id)),
    selectedIds: new Set(['D']),
    isSelectMode: true,
    loadBoardColumn,
  })

  render(
    <ColumnHeader
      status='saved'
      count={3}
      jobs={saved}
      onCollapse={onCollapse}
    />,
  )

  const selectColumn = screen.getByRole('checkbox', { name: '全选已保存职位' })

  await user.click(selectColumn)
  await waitFor(() => expect(selectColumn).toBeChecked())
  expect(loadBoardColumn).toHaveBeenCalledExactlyOnceWith('saved')
  expect(store.getState().selectedIds).toEqual(new Set(['A', 'B', 'C', 'D']))

  await user.click(selectColumn)
  expect(store.getState().selectedIds).toEqual(new Set(['D']))
  act(() => store.getState().exitSelectMode())

  const menu = screen.getByRole('button', { name: '已保存列操作' })

  await user.click(menu)
  expect(onCollapse).not.toHaveBeenCalled()
  await user.click(screen.getByRole('menuitem', { name: '收起此列' }))
  await waitFor(() => expect(onCollapse).toHaveBeenCalledTimes(1))
  expect(screen.queryByRole('menu')).toBeNull()
})

test('卡片首行显示职位，第二行显示公司标志、名称与地点，跟进条从日期开始', () => {
  const future = new Date()

  future.setDate(future.getDate() + 3)

  const yyyy = future.getFullYear()
  const mm = String(future.getMonth() + 1).padStart(2, '0')
  const dd = String(future.getDate()).padStart(2, '0')

  const item = {
    ...job('T'),
    company: '腾讯',
    company_logo: '/company-test.svg',
    position: '前端开发工程师',
    location: '深圳',
    next_action: '投递结果',
    next_action_date: `${yyyy}-${mm}-${dd}`,
  }

  render(
    <BoardCardActions
      columns={{
        saved: [item],
        applied: [],
        assessment: [],
        screen: [],
        written: [],
        interview: [],
        offer: [],
        rejected: [],
      }}
      onMove={vi.fn()}
    >
      <ColumnCard job={item} />
    </BoardCardActions>,
  )

  const title = screen.getByRole('button', { name: '查看 腾讯 前端开发工程师' })
  const company = screen.getByText('腾讯')
  const companyRow = company.parentElement!
  const logo = companyRow.querySelector('img')

  expect(screen.getAllByAltText('')).toEqual([logo])
  expect(logo).toHaveAttribute('src', item.company_logo)
  expect(companyRow.firstElementChild).toContainElement(logo)
  expect(companyRow.children[1]).toBe(company)
  expect(companyRow.lastElementChild).toBe(screen.getByText('深圳'))
  expect(title).toHaveAttribute('data-drag-handle')

  expect(
    Boolean(
      title.compareDocumentPosition(company) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true)

  const action = screen.getByText('投递结果')

  const schedule = screen.getByText(
    future.getMonth() + 1 + '/' + future.getDate(),
  )

  expect(action.parentElement?.firstElementChild).toContainElement(schedule)
  expect(schedule).toHaveAttribute('datetime', item.next_action_date)
  expect(action.parentElement?.children[1]).toBe(action)
})

test('拖动预览只显示与原卡相同的职位信息和公司标志，不包含封面或交互按钮', () => {
  const item = { ...job('A'), company_logo: '/logo.svg', location: '杭州' }
  const { container } = render(cards(vi.fn(), [item]))
  const [original, , preview] = container.querySelectorAll('[data-slot=card]')

  expect(preview.textContent).toBe(original.textContent)
  expect(preview.querySelector('button')).toBeNull()
  expect(preview.querySelectorAll('img')).toHaveLength(1)
  expect(preview.querySelector('img')).toHaveAttribute('src', item.company_logo)
})
