// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { frameSteps, motionValue, useMotionTemplate } from 'motion/react'
import { expect, test, vi } from 'vitest'
import type {
  ContainerRegistration,
  DragSession,
} from '@/components/ui/cross-list-drag/types'
import { useDragDestination } from '@/components/ui/cross-list-drag/hooks/use-drag-destination'

function viewport() {
  const el = document.createElement('div')

  Object.defineProperties(el, {
    clientWidth: { value: 300 },
    scrollWidth: { value: 400 },
    clientHeight: { value: 400 },
    scrollHeight: { value: 440 },
  })

  el.scrollBy = vi.fn(({ left = 0, top = 0 }: ScrollToOptions) => {
    el.scrollLeft = Math.max(0, Math.min(100, el.scrollLeft + left))
    el.scrollTop = Math.max(0, Math.min(40, el.scrollTop + top))
  }) as typeof el.scrollBy

  return el
}

function setup() {
  const board = viewport()

  board.getBoundingClientRect = vi.fn(() => new DOMRect(0, 0, 300, 500))

  const containers = new Map<string, ContainerRegistration>()

  const column = (id: string, left: number) => {
    const el = viewport()

    el.getBoundingClientRect = vi.fn(
      () => new DOMRect(left - board.scrollLeft, 100, 195, 400),
    )

    containers.set(id, {
      id,
      label: id,
      axis: 'y',
      element: el,
      scrollElement: el,
      itemIds: [],
    })

    board.append(el)

    return el
  }

  const source = column('assessment', 0)
  const target = column('screen', 205)

  const session: DragSession = {
    kind: 'pointer',
    pointerId: 1,
    itemId: 'first',
    sourceId: 'assessment',
    sourceIndex: 0,
    itemElement: source,
    startPoint: { x: 30, y: 120 },
    startRect: new DOMRect(0, 100, 195, 76),
    active: true,
    touchTimer: null,
    destination: null,
  }

  const overlayX = motionValue(0)
  const overlayY = motionValue(0)

  const params: Parameters<typeof useDragDestination>[0] = {
    overlayX,
    overlayY,
    containersRef: { current: containers },
    sessionRef: { current: session },
    scrollAreasRef: {
      current: [
        { ref: { current: board }, axis: 'x', threshold: 48, maxStep: 16 },
      ],
    },
  }

  const { result } = renderHook(() => ({
    ...useDragDestination(params),
    transform: useMotionTemplate`translate3d(${overlayX}px, ${overlayY}px, 0)`,
  }))

  const move = (x: number, y = 200) => result.current.updateDrag({ x, y })
  let timestamp = 0

  const tick = (delta = 1000 / 60) =>
    act(() => {
      timestamp += delta

      for (const step of Object.values(frameSteps))
        step.process({ delta, timestamp, isProcessing: true })
    })

  return { board, source, target, result, move, tick }
}

test('同一帧的多次移动只读取一次几何，浮层在该帧跟上最后的坐标', () => {
  const { board, source, target, result, move, tick } = setup()

  move(100)
  move(170)
  move(240)
  tick()
  expect(result.current.transform.get()).toBe('translate3d(210px, 80px, 0)')
  expect(result.current.destination?.containerId).toBe('screen')
  tick()

  for (const el of [board, source, target])
    expect(el.getBoundingClientRect).toHaveBeenCalledTimes(1)
  expect(board.scrollBy).not.toHaveBeenCalled()
  move(120)
  tick()
  expect(result.current.transform.get()).toBe('translate3d(90px, 80px, 0)')
})

test('松手时同步命中，但折叠栏下被裁掉的列不是可放置区', () => {
  const { board, target, result, move, tick } = setup()

  move(280)
  act(() => result.current.updateDestination({ x: 295, y: 200 }))
  expect(result.current.destination?.containerId).toBe('screen')
  act(() => result.current.updateDestination({ x: 320, y: 200 }))
  expect(result.current.destination).toBeNull()
  result.current.cancelFrame()
  tick()
  expect(target.getBoundingClientRect).toHaveBeenCalledTimes(1)
  expect(board.scrollBy).not.toHaveBeenCalled()
})

test('先滚动看板再命中新露出的空列，不额外测量占位', () => {
  const { board, target, result, move, tick } = setup()

  target.dataset.motionProjectRows = ''

  target.getBoundingClientRect = vi.fn(
    () => new DOMRect(305 - board.scrollLeft, 100, 95, 400),
  )

  const query = vi.spyOn(target, 'querySelector')

  move(297)
  tick()
  result.current.cancelFrame()

  expect(result.current.destination).toEqual({
    containerId: 'screen',
    index: 0,
  })

  expect(target.getBoundingClientRect).toHaveBeenCalledTimes(1)
  expect(query).not.toHaveBeenCalledWith('[data-motion-drag-slot]')
})

test.each([60, 120])('横向边缘滚动在 %i Hz 下的距离一致，到边界即停', (hz) => {
  const { board, move, tick } = setup()

  for (let i = 0; i < hz / 10; i++) {
    move(297)
    tick(1000 / hz)
  }

  expect(board.scrollLeft).toBe(90)
  tick()
  expect(board.scrollLeft).toBe(100)

  const reads = vi.mocked(board.getBoundingClientRect).mock.calls.length

  tick()
  expect(board.getBoundingClientRect).toHaveBeenCalledTimes(reads)
})

test('首帧延迟不放大边缘步长，纵向滚动取消后不再读取或滚动', () => {
  const { target, result, move, tick } = setup()

  move(230, 499)
  tick(40)
  expect(target.scrollTop).toBe(18)
  expect(target.getBoundingClientRect).toHaveBeenCalledTimes(1)
  result.current.cancelFrame()
  tick()
  expect(target.scrollBy).toHaveBeenCalledTimes(1)
  expect(target.getBoundingClientRect).toHaveBeenCalledTimes(1)
})
