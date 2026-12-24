// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import {
  findScrollableAncestor,
  autoScrollAtEdge,
  useMotionReorder,
} from '../motion-reorder'

it('按轴找到最近的可滚动父容器，仅靠近边缘时滚动', () => {
  render(
    <div style={{ overflowX: 'auto' }}>
      <div style={{ overflowY: 'scroll' }}>
        <span>行</span>
      </div>
    </div>,
  )

  const row = screen.getByText('行')
  const y = findScrollableAncestor(row, 'y')!
  const x = findScrollableAncestor(row, 'x')!

  expect(y).toBe(row.parentElement)
  expect(x).toBe(y.parentElement)

  for (const el of [x, y]) {
    el.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200)
    el.scrollBy = vi.fn()
  }

  expect(autoScrollAtEdge(x, { x: 100, y: 1 }, 'x')).toBe(false)
  autoScrollAtEdge(y, { x: 100, y: 0 }, 'y')
  autoScrollAtEdge(x, { x: 200, y: 100 }, 'x')
  expect(y.scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -18 })
  expect(x.scrollBy).toHaveBeenCalledExactlyOnceWith({ left: 18 })
})

it('拖动被取消后忽略迟到排序，下一轮只提交完成时的顺序', () => {
  const onCommit = vi.fn()
  const values = ['A', 'B']

  const { result } = renderHook(() =>
    useMotionReorder({ values, axis: 'y', onCommit }),
  )

  act(() => result.current.startDragging())
  act(() => result.current.setDraft((items) => [...items].reverse()))
  fireEvent.pointerCancel(window)

  act(() => {
    result.current.setDraft(['B', 'A'])
    result.current.finishDragging()
  })

  expect(result.current.draft).toEqual(values)
  expect(onCommit).not.toHaveBeenCalled()
  act(() => result.current.startDragging())
  act(() => result.current.setDraft(['B', 'A']))
  act(() => result.current.finishDragging())
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(['B', 'A'])
})

it('键盘操作忽略无效值和两端越界，连续移动使用最近草稿，取消拖动保留键盘结果', () => {
  const onCommit = vi.fn()
  const values = ['甲', '乙', '丙']

  const { result } = renderHook(() =>
    useMotionReorder({
      values,
      axis: 'x',
      onCommit,
      syncValuesWhileIdle: false,
    }),
  )

  const { moveByKeyboard: move } = result.current

  act(() => {
    move('甲', -1)
    move('丙', 1)
    move('不存在', 1)
  })

  expect(onCommit).not.toHaveBeenCalled()

  act(() => {
    move('甲', 1)
    move('甲', 1)
  })

  expect(onCommit).toHaveBeenNthCalledWith(1, ['乙', '甲', '丙'])
  expect(onCommit).toHaveBeenNthCalledWith(2, ['乙', '丙', '甲'])
  act(() => result.current.startDragging())
  act(() => result.current.setDraft(['丙', '乙', '甲']))
  fireEvent.blur(window)
  expect(result.current.draft).toEqual(['乙', '丙', '甲'])
  expect(onCommit).toHaveBeenCalledTimes(2)
})

it('暂存模式下键盘只更新草稿，无滚动祖先时无需滚动', () => {
  const onCommit = vi.fn()
  const values = ['甲', '乙']

  const { result } = renderHook(() =>
    useMotionReorder({ values, axis: 'y', onCommit, commitOnKeyboard: false }),
  )

  act(() => result.current.moveByKeyboard('乙', -1))
  expect(result.current.draft).toEqual(['乙', '甲'])
  expect(onCommit).not.toHaveBeenCalled()
  expect(findScrollableAncestor(document.createElement('div'), 'y')).toBeNull()
})
