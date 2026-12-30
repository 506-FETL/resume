// @vitest-environment jsdom
import { act, fireEvent, render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { CrossListDragProvider } from '@/components/ui/cross-list-drag'
import { resolveItemIndex } from '@/components/ui/cross-list-drag/geometry'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { BoardColumnDropArea } from '@/pages/tracker/components/board/column-drop-area'

vi.mock('@/pages/tracker/components/board/column-card', () => ({
  ColumnCard: ({ job }: { job: JobApplication }) => <span>{job.id}</span>,
}))

vi.mock('@/pages/tracker/store', () => ({
  default: (selector: (s: unknown) => unknown) =>
    selector({
      jobs: [{ id: 'a', status: 'saved' }],
      boardMoves: new Map(),
      pageMore: {},
      pageLoading: {},
      pageErrors: {},
    }),
}))

function edgeIndex(column: string, rows: [string, number][], top: number) {
  const element = document.createElement('div')

  element.dataset.motionProjectRows = ''
  element.style.rowGap = '10px'
  element.scrollTop = 40

  for (const [id, offset] of rows) {
    const card = document.createElement('div')

    if (id === 'slot') card.dataset.motionDragSlot = ''
    else {
      card.dataset.motionDragContainerId = column
      card.dataset.motionDragItem = id
    }

    Object.defineProperties(card, {
      offsetTop: { value: offset },
      offsetHeight: { value: id === 'b' ? 110 : 55 },
    })

    element.append(card)
  }

  document.body.append(element)

  const result = resolveItemIndex(
    { x: 0, y: top + 100 - 40 },
    { id: column, axis: 'y', element },
    {
      sourceId: 'saved',
      sourceIndex: 0,
      itemId: 'a',
      startRect: new DOMRect(0, 0, 240, 80),
    },
    100,
  )

  element.remove()

  return result
}

const positions: [string, number][][] = [
  [
    ['slot', 0],
    ['b', 90],
    ['c', 210],
  ],
  [
    ['b', 0],
    ['slot', 120],
    ['c', 210],
  ],
  [
    ['b', 0],
    ['c', 120],
    ['slot', 185],
  ],
]

test('跨列让位期间，异高卡片的命中线保持稳定', () => {
  for (const rows of positions) {
    expect(edgeIndex('applied', rows, 54)).toBe(0)
    expect(edgeIndex('applied', rows, 55)).toBe(1)
    expect(edgeIndex('applied', rows, 147)).toBe(1)
    expect(edgeIndex('applied', rows, 148)).toBe(2)
  }
})

test('同列让位保留源卡片原先占据的高度，下标排除被拖卡片', () => {
  for (const rows of positions) {
    expect(edgeIndex('saved', rows, 144)).toBe(0)
    expect(edgeIndex('saved', rows, 145)).toBe(1)
    expect(edgeIndex('saved', rows, 237)).toBe(1)
    expect(edgeIndex('saved', rows, 238)).toBe(2)
  }
})

function view(saved: string[], applied: string[], onDrop: () => Promise<void>) {
  const jobs = (ids: string[]) => ids.map((id) => ({ id }) as JobApplication)

  return (
    <CrossListDragProvider onDrop={onDrop} renderOverlay={(id) => id}>
      <BoardColumnDropArea status='saved' jobs={jobs(saved)} reduceMotion />
      <BoardColumnDropArea status='applied' jobs={jobs(applied)} reduceMotion />
    </CrossListDragProvider>
  )
}

function setup(saved = ['a', 'b'], applied = ['c']) {
  let finish!: () => void

  const save = new Promise<void>((resolve) => {
    finish = resolve
  })

  const drop = vi.fn(() => save)
  const { container, rerender } = render(view(saved, applied, drop))

  const card = () =>
    container.querySelector<HTMLElement>('[data-motion-drag-item=a]')!

  const slot = () =>
    container.querySelector<HTMLElement>('[data-motion-drag-slot]')

  const key = (name: string) => fireEvent.keyDown(card(), { key: name })

  const update = (from: string[], to: string[]) =>
    rerender(view(from, to, drop))

  card().focus()
  key(' ')

  return { card, slot, key, drop, update, finish }
}

test('键盘同列预览和取消无写入；保存未响应时，乐观重排即可撤占位', async () => {
  const { card, slot, key, drop, update, finish } = setup()

  key('ArrowDown')
  expect(slot()?.previousElementSibling).toHaveTextContent('b')
  key('Escape')
  expect(slot()).toBeNull()
  expect(drop).not.toHaveBeenCalled()
  expect(card()).toHaveFocus()

  key(' ')
  key('ArrowDown')
  key('Enter')

  expect(drop).toHaveBeenCalledExactlyOnceWith({
    itemId: 'a',
    sourceId: 'saved',
    sourceIndex: 0,
    destinationId: 'saved',
    destinationIndex: 1,
  })

  expect(slot()).toBeInTheDocument()
  update(['b', 'a'], ['c'])
  expect(slot()).toBeNull()
  expect(card()).toHaveFocus()
  expect(card()).toHaveAttribute('data-motion-drag-index', '1')

  await act(async () => finish())
  expect(card()).toHaveFocus()
})

test('跨列进入第十三个位置，窗口保留新卡且焦点跟随', async () => {
  const rows = Array.from({ length: 12 }, (_, i) => 'b' + i)
  const { card, slot, key, drop, update, finish } = setup(['a'], rows)

  key('ArrowRight')

  for (let i = 0; i < 12; i++) key('ArrowDown')
  expect(slot()?.previousElementSibling).toHaveTextContent('b11')
  expect(drop).not.toHaveBeenCalled()
  key(' ')

  expect(drop).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      destinationId: 'applied',
      destinationIndex: 12,
    }),
  )

  update([], [...rows, 'a'])
  expect(slot()).toBeNull()
  expect(card()).toHaveFocus()
  expect(card()).toHaveAttribute('data-motion-drag-index', '12')
  await act(async () => finish())
  expect(card()).toHaveFocus()
})

test('指针松手保留真实高度和占位，乐观调整后连续落位，慢请求不会阻塞交接', async () => {
  let finish!: () => void

  const save = new Promise<void>((resolve) => {
    finish = resolve
  })

  const drop = vi.fn(() => save)
  const { container, rerender } = render(view(['a', 'b'], [], drop))

  const card = container.querySelector<HTMLElement>(
    '[data-motion-drag-item=a]',
  )!

  const column = container.querySelector<HTMLElement>(
    '[data-motion-drop-container=saved]',
  )!

  const slot = () =>
    container.querySelector<HTMLElement>('[data-motion-drag-slot]')

  const pointer = {
    button: 0,
    isPrimary: true,
    pointerId: 1,
    pointerType: 'mouse',
    clientX: 60,
  }

  vi.spyOn(column, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 240, 500),
  )

  vi.spyOn(card, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, Number(card.dataset.motionDragIndex) * 100, 240, 90),
  )

  vi.spyOn(card, 'hasPointerCapture').mockReturnValue(false)
  vi.spyOn(card, 'setPointerCapture').mockImplementation(() => {})

  fireEvent.pointerDown(card, { ...pointer, clientY: 20 })
  fireEvent.pointerMove(window, { ...pointer, clientY: 240 })

  const preview = document.querySelector<HTMLElement>(
    '[data-motion-drag-preview]',
  )!

  const animation = { cancel: vi.fn(), onfinish: () => {} }
  const animate = vi.fn(() => animation)

  Object.defineProperty(preview, 'animate', { value: animate })
  expect(slot()?.style.height).toBe('90px')
  expect(drop).not.toHaveBeenCalled()

  fireEvent.pointerUp(window, { ...pointer, clientY: 240 })

  expect(drop).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ destinationIndex: 1 }),
  )

  expect(slot()).toBeInTheDocument()
  expect(animate).not.toHaveBeenCalled()

  rerender(view(['b', 'a'], [], drop))
  expect(slot()).toBeNull()

  expect(animate).toHaveBeenCalledExactlyOnceWith(
    [
      { transform: 'translate3d(0px, 220px, 0)', opacity: 1 },
      { transform: 'translate3d(0px, 100px, 0) scale(1, 1)', opacity: 1 },
    ],
    expect.objectContaining({ duration: 200 }),
  )

  expect(card).toHaveClass('opacity-0!')

  act(() => animation.onfinish())
  expect(preview).not.toBeInTheDocument()
  expect(card).not.toHaveClass('opacity-0!')
  await act(async () => finish())
  expect(animate).toHaveBeenCalledTimes(1)
})

test('同列键盘快速反向让位时，焦点仍在拖动卡片上', () => {
  const { card, key, slot, drop } = setup(['b', 'a', 'c'])

  key('ArrowDown')
  expect(card()).toHaveFocus()
  key('ArrowUp')
  expect(card()).toHaveFocus()
  key('ArrowUp')
  expect(card()).toHaveFocus()
  expect(slot()?.nextElementSibling).toHaveTextContent('b')

  key('Escape')
  expect(card()).toHaveFocus()
  expect(drop).not.toHaveBeenCalled()
})

test('键盘进入空列时仅保留落点，取消后恢复本列的快速新增', () => {
  const { card, key, slot } = setup(['a'], [])
  const lane = card().parentElement!.nextElementSibling!

  key('ArrowRight')
  expect(lane).toContainElement(slot())
  expect(lane).not.toHaveTextContent('快速新增')
  key('Escape')
  expect(lane).toHaveTextContent('快速新增')
  expect(card()).toHaveFocus()
})

test('进入拖动时暂停列尾观察，取消后继续沿用原有分页', () => {
  const observe = vi.fn()
  const disconnect = vi.fn()

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = observe
      disconnect = disconnect
    },
  )

  try {
    const { key } = setup(
      ['a'],
      Array.from({ length: 13 }, (_, i) => 'b' + i),
    )

    expect(observe).toHaveBeenCalledTimes(1)
    expect(disconnect).toHaveBeenCalledTimes(1)
    key('ArrowRight')
    key('ArrowDown')
    expect(observe).toHaveBeenCalledTimes(1)
    key('Escape')
    expect(observe).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
