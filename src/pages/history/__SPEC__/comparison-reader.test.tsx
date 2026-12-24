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
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  db,
  id,
  setupDB,
  first,
  version,
  range,
  delayed,
  record,
} from './records'
import useHistoryStore from '../store'
import { resetHistoryOptions } from '../store/options'
import CompareDialog from '../components/compare-dialog'
import {
  useDefaultBase,
  useComparison,
} from '../components/compare-dialog/use-comparison'
import VersionJobPicker from '../components/shared/version-job-picker'
import { versionOptions } from '../components/compare-dialog/version-options'
import { useJobSummaries } from '../hooks/use-job-summaries'
import TagInput from '../components/shared/tag-input'

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

const state = useHistoryStore.getState

const query = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  lt: vi.fn().mockReturnThis(),
  gt: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
  range,
}

beforeEach(async () => {
  setupDB()
  db.from.mockReturnValue(query)
  resetHistoryOptions()
  state().resetJobOptions()
  await state().init(id)
  Object.assign(Element.prototype, { getAnimations: () => [] })
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
})

async function click(name: string | RegExp, role = 'button') {
  fireEvent.click(await screen.findByRole(role, { name }))
}

function menu(name: string) {
  fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' })
}

test('跨页对比先找较早版本，失败后允许重试；载入更多时追加页外选项并将焦点移到首个新增项', async () => {
  query.maybeSingle
    .mockResolvedValueOnce({ error: new Error('读取失败') })
    .mockResolvedValueOnce({ data: version(1) })

  render(
    <CompareDialog
      open
      selectedVersion={version(2)}
      onOpenChange={vi.fn()}
      returnFocusTo={null}
    />,
  )

  await click('重新加载')
  await screen.findByText('两版简历的正文内容相同')
  expect(query.lt).toHaveBeenCalledWith('version_no', 2)
  expect(query.eq).toHaveBeenCalledWith('user_id', 'owner')
  expect(query.eq).toHaveBeenCalledWith('resume_id', id)
  expect(query.eq).toHaveBeenCalledWith('status', 'frozen')
  expect(query.gt).not.toHaveBeenCalled()

  expect(
    screen.getByRole('button', { name: '对比基准版本' }),
  ).toHaveTextContent('第 1 版')

  range.mockResolvedValueOnce({ data: [version(1)] })
  menu('对比目标版本')
  await click('加载更多', 'menuitem')

  const option = await screen.findByRole('menuitemradio', { name: /第 1 版/ })

  expect(option).toHaveFocus()
  expect(range).toHaveBeenCalledWith(2, 12)
  fireEvent.click(option)

  expect(
    screen.getByRole('button', { name: '对比目标版本' }),
  ).toHaveTextContent('第 1 版')
})

test('没有较早版本时查询更晚版本，关闭中途收到的旧结果不能成为下次基准', async () => {
  const delayedResult = delayed<object>()

  query.maybeSingle
    .mockReturnValueOnce(delayedResult.promise)
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: version(7) })

  const selected = version(6)

  const { result, rerender } = renderHook(
    (open) => useDefaultBase(open, selected),
    { initialProps: true },
  )

  rerender(false)
  await act(async () => delayedResult.resolve({ data: version(4) }))
  expect(result.current.choice).toBeUndefined()
  rerender(true)
  await waitFor(() => expect(result.current.choice).toMatchObject({ id: 7 }))
  expect(query.gt).toHaveBeenCalledWith('version_no', 6)

  expect(query.order).toHaveBeenLastCalledWith('version_no', {
    ascending: true,
  })
})

test('两边读取分别失败后重试，保留已读回的快照，当前内容错误单独刷新', async () => {
  const a = version(3)
  const b = version(2)

  db.snapshot
    .mockRejectedValueOnce(new Error('左边'))
    .mockRejectedValueOnce(new Error('右边'))

  const { result, rerender } = renderHook(
    (current: boolean) => useComparison(true, a, current ? 'current' : b),
    { initialProps: false },
  )

  await waitFor(() =>
    expect(state().snapshotErrors).toEqual({ 3: '左边', 2: '右边' }),
  )

  expect(result.current.failed).toBe(true)
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(db.snapshot).toHaveBeenCalledTimes(4)
  expect(result.current.changed).toBe(0)
  rerender(true)
  db.resume.mockRejectedValueOnce(new Error('刷新当前简历失败'))
  await act(() => state().reloadCurrentResume())
  expect(result.current.failed).toBe(true)
  db.resume.mockResolvedValueOnce({ ...record, basics: { name: '新姓名' } })
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.failed).toBe(false))
  expect(result.current.changed).toBe(1)
  expect(db.snapshot).toHaveBeenCalledTimes(4)
})

test('非默认时间线不能成为全量版本选择器的首页，选项失败可以重新加载', async () => {
  await state().showVersionPage(
    { ...state().versionFilter, keyword: '前端' },
    0,
  )

  const options = versionOptions(id, 3).getState

  expect(options().items).toHaveLength(0)

  range
    .mockResolvedValueOnce({ error: new Error('无法访问') })
    .mockResolvedValueOnce({ data: first.items })

  await options().load('owner', 'open')
  expect(options().error).toBe('无法访问')
  await options().load('owner', 'open')
  expect(options().items).toEqual(first.items)
})

test('岗位摘要失败就地重试，选择列表加载失败独立重试，选择后复用已有摘要', async () => {
  db.jobs.mockRejectedValueOnce(new Error('岗位暂不可用'))

  const change = vi.fn()

  render(<VersionJobPicker value='company' onChange={change} />)
  await screen.findByText('岗位暂不可用')
  await click('重试')
  await screen.findByText('示例公司 · 开发')

  range
    .mockResolvedValueOnce({ error: new Error('列表读取失败') })
    .mockResolvedValueOnce({
      data: [{ id: 'b', company: '另一家公司', position: '设计' }],
    })

  menu('关联岗位')
  await click('重试', 'menuitem')
  await click(/另一家公司/, 'menuitemradio')
  expect(change).toHaveBeenCalledWith('b')

  const { result } = renderHook(() => useJobSummaries('b'))

  expect(result.current.options).toEqual([
    { id: 'b', label: '另一家公司 · 设计' },
  ])

  expect(db.jobs).toHaveBeenCalledTimes(2)
})

test('标签输入法组字期间不提交，忽略空值和去空格后的重复标签', () => {
  const change = vi.fn()

  render(<TagInput value={['机器学习']} onChange={change} />)

  const input = screen.getByPlaceholderText('输入后按回车添加')

  const enter = (value: string, isComposing = false) => {
    fireEvent.change(input, { target: { value } })
    fireEvent.keyDown(input, { key: 'Enter', isComposing })
  }

  enter('待输入', true)
  enter(' ')
  enter(' 机器学习 ')
  expect(change).not.toHaveBeenCalled()
  expect(input).toHaveValue('')
  enter(' 前端 ')
  expect(change).toHaveBeenCalledWith(['机器学习', '前端'])
})
