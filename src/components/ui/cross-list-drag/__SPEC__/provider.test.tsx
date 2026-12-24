// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { frameSteps } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import {
  CrossListDragProvider,
  useCrossListContainer,
  useCrossListItem,
} from '..'
import type { CrossListDropResult } from '..'

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: vi.fn(() => true),
}))

function Row({
  id,
  containerId,
  index,
}: {
  id: string
  containerId: string
  index: number
}) {
  const { dragging, settling, getDragProps } = useCrossListItem({
    id,
    containerId,
    index,
  })

  return (
    <div {...getDragProps()} data-dragging={dragging} data-settling={settling}>
      {id}
      <button>打开{id}</button>
    </div>
  )
}

function Column({ id, itemIds }: { id: string; itemIds: string[] }) {
  const { ref, destinationIndex } = useCrossListContainer({ id, itemIds })

  return (
    <section
      role='list'
      aria-label={id}
      ref={ref}
      data-position={destinationIndex}
    >
      {itemIds.map((item, index) => (
        <Row key={item} id={item} containerId={id} index={index} />
      ))}
    </section>
  )
}

function board(
  onDrop: (result: CrossListDropResult) => void | Promise<void> = vi.fn(),
) {
  vi.useFakeTimers()

  const onClick = vi.fn()
  const scroller = document.createElement('div')

  scroller.getBoundingClientRect = () => new DOMRect(0, 0, 300, 200)

  Object.defineProperties(scroller, {
    clientWidth: { value: 300 },
    scrollWidth: { value: 400 },
  })

  scroller.scrollBy = vi.fn()

  function tree(target = true) {
    return (
      <CrossListDragProvider
        onDrop={onDrop}
        scrollAreas={[{ axis: 'x', ref: { current: scroller } }]}
        renderOverlay={(id, settling) => (settling ? '放下' + id : '拖动' + id)}
      >
        <div onClick={onClick}>
          <Column id='甲' itemIds={['A', 'B']} />
          {target && <Column id='乙' itemIds={['C']} />}
          <Column id='丙' itemIds={[]} />
        </div>
      </CrossListDragProvider>
    )
  }

  const view = render(tree())
  const [left, right] = screen.getAllByRole('list')

  const [row, other, last] = screen.getAllByRole('listitem')

  ;[left, right, row, other, last].forEach((el, i) => {
    el.getBoundingClientRect = () =>
      new DOMRect(
        [0, 200, 0, 0, 200][i],
        i === 3 ? 50 : 0,
        100,
        i < 2 ? 200 : 50,
      )
  })

  const capture = vi.fn()
  const release = vi.fn()

  Object.assign(row, {
    hasPointerCapture: () =>
      capture.mock.calls.length > release.mock.calls.length,
    setPointerCapture: capture,
    releasePointerCapture: release,
  })

  Object.defineProperties(right, {
    clientHeight: { value: 200 },
    scrollHeight: { value: 250 },
  })

  left.scrollBy = vi.fn()
  right.scrollBy = vi.fn(() => {
    right.scrollTop += 1
  })

  return {
    onClick,
    onDrop,
    row,
    other,
    right,
    scroller,
    capture,
    release,
    removeTarget: () => view.rerender(tree(false)),
    unmount: view.unmount,
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.mocked(useReducedMotion).mockReturnValue(true)
})

it('键盘拖动报告来源和目标，限制插入位置并支持空列表', () => {
  const { row, onDrop, right } = board()
  const key = (key: string) => fireEvent.keyDown(row, { key })

  fireEvent.keyDown(screen.getByRole('button', { name: '打开A' }), {
    key: 'Enter',
  })

  expect(row).toHaveAttribute('data-dragging', 'false')
  key(' ')

  expect(
    screen.getByText('已拾取可拖动项目，当前位置为甲第 1 位'),
  ).toBeInTheDocument()

  key('ArrowLeft')
  key('ArrowUp')
  key('ArrowDown')
  key('ArrowDown')
  expect(screen.getByText('准备移到甲第 2 位')).toBeInTheDocument()
  key('ArrowRight')
  expect(right).toHaveAttribute('data-position', '1')
  key('ArrowRight')
  expect(screen.getByText('准备移到丙第 1 位')).toBeInTheDocument()
  key('Enter')

  expect(onDrop).toHaveBeenCalledExactlyOnceWith({
    sourceId: '甲',
    sourceIndex: 0,
    destinationId: '丙',
    destinationIndex: 0,
    itemId: 'A',
  })

  expect(screen.getByText('已放下拖动项目')).toBeInTheDocument()
})

it('移出焦点、按 Escape 或目标消失时取消，不写入', () => {
  const { row, other, onDrop, removeTarget } = board()
  const start = () => fireEvent.keyDown(row, { key: 'Enter' })

  start()
  fireEvent.focusIn(other)
  expect(screen.getByText('已取消拖动')).toBeInTheDocument()
  start()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(row).toHaveAttribute('data-dragging', 'false')
  start()
  fireEvent.keyDown(row, { key: 'ArrowRight' })
  removeTarget()
  expect(screen.getByText('拖动项目已变化，已取消拖动')).toBeInTheDocument()
  expect(onDrop).not.toHaveBeenCalled()
})

const down = {
  pointerId: 1,
  isPrimary: true,
  button: 0,
  pointerType: 'mouse',
  clientX: 15,
  clientY: 15,
}

const over = { ...down, clientX: 298, clientY: 199 }

it('越过阈值后捕获主指针，在边缘滚动，按松手坐标落位并只拦截一次鼠标误触', () => {
  const { row, right, scroller, onDrop, capture, release, onClick } = board()

  fireEvent.pointerDown(row, down)
  fireEvent.pointerMove(window, { ...over, pointerId: 2 })
  fireEvent.pointerMove(window, { ...down, clientX: 17 })
  expect(capture).not.toHaveBeenCalled()
  fireEvent.pointerMove(window, over)
  expect(capture).toHaveBeenCalledWith(1)
  expect(document.body.style.userSelect).toBe('none')

  act(() =>
    frameSteps.read.process({
      delta: 1000 / 60,
      timestamp: 100,
      isProcessing: true,
    }),
  )

  expect(right).toHaveAttribute('data-position', '1')
  expect(right.scrollBy).toHaveBeenCalledWith({ top: 18, behavior: 'instant' })

  expect(scroller.scrollBy).toHaveBeenCalledWith({
    left: 17,
    behavior: 'instant',
  })

  fireEvent.pointerUp(window, { ...over, clientY: 12 })

  expect(onDrop).toHaveBeenCalledExactlyOnceWith({
    sourceId: '甲',
    sourceIndex: 0,
    destinationId: '乙',
    destinationIndex: 0,
    itemId: 'A',
  })

  expect(release).toHaveBeenCalledWith(1)
  expect(document.body.style.userSelect).toBe('')
  expect(screen.queryByText('拖动A')).toBeNull()
  fireEvent.click(row, { detail: 0 })
  fireEvent.click(row, { detail: 1 })
  expect(onClick).toHaveBeenCalledTimes(1)
  fireEvent.click(row, { detail: 1 })
  expect(onClick).toHaveBeenCalledTimes(2)
})

it('子按钮不启动拖动，指针取消、失焦和卸载恢复光标', () => {
  const { row, onDrop, capture, release, unmount } = board()

  fireEvent.pointerDown(screen.getByRole('button', { name: '打开A' }), down)
  fireEvent.pointerMove(window, over)
  expect(capture).not.toHaveBeenCalled()

  for (const cancel of [
    () => fireEvent.pointerCancel(window, down),
    () => fireEvent.blur(window),
    unmount,
  ]) {
    fireEvent.pointerDown(row, down)
    fireEvent.pointerMove(window, over)
    expect(document.body.style.cursor).toBe('grabbing')
    cancel()
    expect(document.body.style.cursor).toBe('')
  }

  expect(release).toHaveBeenCalledTimes(3)
  expect(onDrop).not.toHaveBeenCalled()
})

it('触摸滑动不启动拖动，长按后仅响应发起的手指', () => {
  const { row, onDrop } = board()
  const touch = { identifier: 2, clientX: 15, clientY: 15 }
  const moved = { ...touch, clientX: 245, clientY: 80 }
  const start = () => fireEvent.touchStart(row, { touches: [touch] })

  start()
  fireEvent.touchMove(window, { touches: [moved] })
  act(() => vi.advanceTimersByTime(200))
  expect(row).toHaveAttribute('data-dragging', 'false')
  start()
  fireEvent.touchCancel(window, { changedTouches: [touch] })
  start()
  act(() => vi.advanceTimersByTime(200))
  expect(screen.getByText('拖动A')).toBeInTheDocument()
  fireEvent.touchMove(window, { touches: [moved] })
  fireEvent.touchEnd(window, { changedTouches: [{ ...moved, identifier: 3 }] })
  expect(onDrop).not.toHaveBeenCalled()
  fireEvent.touchEnd(window, { changedTouches: [moved] })

  expect(onDrop).toHaveBeenCalledWith(
    expect.objectContaining({ destinationId: '乙', destinationIndex: 1 }),
  )
})

it('异步落位等待保存，失败后回到原位置并清理预览', async () => {
  vi.mocked(useReducedMotion).mockReturnValue(false)
  vi.stubGlobal('CSS', { ...globalThis.CSS, escape: (id: string) => id })

  let reject!: () => void

  const pending = new Promise<void>((_, fail) => {
    reject = fail
  })

  const { row } = board(() => pending)

  fireEvent.pointerDown(row, down)
  fireEvent.pointerMove(window, over)

  const preview = screen.getByText('拖动A')
  const animation = { cancel: vi.fn(), onfinish: vi.fn() }
  const animate = vi.fn(() => animation)

  preview.animate = animate as unknown as HTMLElement['animate']
  fireEvent.pointerUp(window, over)
  expect(row).toHaveAttribute('data-dragging', 'true')
  expect(row).toHaveAttribute('data-settling', 'false')
  expect(animate).not.toHaveBeenCalled()
  await act(async () => reject())
  expect(row).toHaveAttribute('data-dragging', 'false')
  expect(row).toHaveAttribute('data-settling', 'true')

  expect(animate).toHaveBeenCalledWith(
    [
      { transform: 'translate3d(283px, 184px, 0)', opacity: 1 },
      { transform: 'translate3d(0px, 0px, 0) scale(1, 1)', opacity: 1 },
    ],
    expect.anything(),
  )

  act(() => {
    animation.onfinish()
  })

  expect(preview).not.toBeInTheDocument()
  expect(row).toHaveAttribute('data-settling', 'false')
})
