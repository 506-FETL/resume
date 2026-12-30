// @vitest-environment jsdom
import {
  cleanup,
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useFeatureGuidesStore as store } from '@/store/feature-guides'
import CommentGuide from '@/modules/review/flows/guide'
import CommentDemo from '@/modules/review/flows/demo'
import AssistantGuide from '@/modules/assistant/flows/guide'
import { gsap } from '../motion'
import SelectionDemo from '../selection'
import { pickGuideSelection, readGuideRects } from '../selection/geometry'
import { findGuideTarget, useGuideAnchor } from '../use-guide-anchor'
import { useFeatureGuide } from '../use-feature-guide'

vi.mock('@/modules/identity/store', () => ({
  default: (select: (s: object) => unknown) =>
    select({ currentUser: { id: 'account' }, authStatus: 'authenticated' }),
}))

const media = vi.hoisted(() => ({ reduced: true }))

vi.mock('@/modules/assistant/store', () => {
  const state = {
    layoutMode: 'drawer',
    previewResumeId: 'resume',
    messages: [{}],
    setCanvasActiveTab: vi.fn(),
    setCanvasMobileOpen: vi.fn(),
  }

  return {
    default: Object.assign(
      (select: (value: object) => unknown) => select(state),
      { getState: () => state },
    ),
  }
})

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => media.reduced,
}))

const page = new DOMRect(10, 10, 360, 500)
const sentence = '开发👩‍💻<b>离线盘点</b>和货位查询功能'
let root: HTMLDivElement
let rects: (range: Range) => DOMRect[]

beforeEach(() => {
  media.reduced = true
  store.setState({ dismissed: {}, active: null })
  vi.spyOn(Math, 'random').mockReturnValue(0)
  root = document.createElement('div')
  root.innerHTML =
    '<style>* { opacity:1; }</style><div data-comment-node-key="work"><p>' +
    sentence +
    '</p></div>'

  document.body.append(root)
  root.style.overflowX = 'hidden'
  root.style.overflowY = 'scroll'
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(page)
  rects = () => [new DOMRect(20, 20, 200, 16)]

  Object.assign(Range.prototype, {
    getBoundingClientRect: () => page,
    getClientRects(this: Range) {
      return rects(this)
    },
  })

  Object.assign(SVGElement.prototype, {
    getTotalLength: () => 68,
    getPointAtLength: (x: number) => ({ x, y: 17 }),
  })

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      notify: (entries: unknown[]) => void
      constructor(notify: (entries: unknown[]) => void) {
        this.notify = notify
      }
      observe(target: Element) {
        this.notify([{ target, intersectionRatio: 1 }])
      }
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cleanup()
  root.remove()
  vi.unstubAllGlobals()

  for (const method of ['getTotalLength', 'getPointAtLength'])
    Reflect.deleteProperty(SVGElement.prototype, method)

  for (const method of ['getClientRects', 'getBoundingClientRect'])
    Reflect.deleteProperty(Range.prototype, method)
})

test('按可见字素选正文，合并同一行的不同文字节点，保持编辑器选区和 DOM 不变', () => {
  root.insertAdjacentHTML(
    'afterbegin',
    `
 <div data-comment-node-key="basics.name"><p>联系方式和其他个人资料不演示</p></div>
 <div hidden data-comment-node-key="extra"><p>未显示的文字也不能用于演示</p></div>
 <div data-comment-node-key="study"><p>太短</p></div>`,
  )

  const original = root.innerHTML
  const selection = window.getSelection()!

  selection.selectAllChildren(root.querySelector('b')!)

  rects = (range) =>
    range.toString() === '离线盘点'
      ? [new DOMRect(20, 20, 50, 16)]
      : [
          new DOMRect(70, 20.5, 30, 16),
          new DOMRect(20, 40, 40, 16),
          new DOMRect(20, 40, 0, 0),
        ]

  const picked = pickGuideSelection(root)!

  expect(picked.text).toBe('开发👩‍💻离线盘点和货位查询')
  expect(picked.range.toString()).toBe(picked.text)

  expect(readGuideRects(picked)).toEqual([
    { left: 20, top: 20.5, width: 80, height: 16 },
    { left: 20, top: 40, width: 40, height: 16 },
  ])

  expect(root.innerHTML).toBe(original)
  expect(selection.toString()).toBe('离线盘点')
  selection.removeAllRanges()
})

test('没有段落时忽略联系方式和日期，跨页裁切、隐藏或卸载时不显示引导', () => {
  root.innerHTML =
    '<div data-comment-node-key="work.date">2020.09 — 2023.12</div><div data-comment-node-key="work.email">email@example.com</div><div data-comment-node-key="work.text">开发离线盘点和货位查询功能</div>'

  const picked = pickGuideSelection(root)!

  expect(picked.element).toBe(root.lastElementChild)

  for (const boxes of [
    [],
    [new DOMRect(8, 20, 100, 20)],
    [new DOMRect(10, 499, 300, 20)],
  ]) {
    rects = () => boxes
    expect(pickGuideSelection(root)).toBeNull()
  }

  rects = () => [new DOMRect(9.8, 20, 100, 20)]
  expect(readGuideRects(picked)).toHaveLength(1)
  root.style.opacity = '0'
  expect(readGuideRects(picked)).toEqual([])
  root.style.opacity = '1'
  root.setAttribute('data-resume-measurement-source', '')
  expect(readGuideRects(picked)).toEqual([])
  root.remove()
  expect(pickGuideSelection(root)).toBeNull()
})

test('选字动画完成后才能评论，文字移出页面只提醒一次', () => {
  media.reduced = false

  const selection = pickGuideSelection(root)!

  const props = {
    selection,
    blocked: false,
    phase: 'select' as const,
    actionLabel: '评论',
    onAction: vi.fn(),
    onReady: vi.fn(),
    onUnavailable: vi.fn(),
  }

  const { rerender } = render(<SelectionDemo {...props} playing={false} />)

  expect(screen.queryByRole('button')).toBeNull()
  rerender(<SelectionDemo {...props} />)

  act(() => {
    gsap.globalTimeline.getChildren().forEach((tween) => tween.totalProgress(1))
  })

  expect(props.onReady).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: '评论' }))
  expect(props.onAction).toHaveBeenCalledTimes(1)
  root.remove()
  fireEvent(window, new Event('resize'))
  fireEvent(window, new Event('resize'))
  expect(props.onUnavailable).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('button')).toBeNull()
})

async function openGuide() {
  const entry = document.createElement('button')

  entry.dataset.resumeCommentTrigger = ''
  root.append(entry)
  entry.focus()

  render(
    <CommentGuide enabled contextKey='resume-1' rootRef={{ current: root }} />,
  )

  const next = await screen.findByRole('button', { name: '看看' })

  await waitFor(() => expect(next).toBeEnabled())
  expect(entry).toHaveFocus()
  fireEvent.keyDown(document, { key: 'Escape' })
  fireEvent.click(entry)
  expect(next).toBeVisible()
  next.focus()
  fireEvent.click(next)

  return entry
}

async function advance(name: string) {
  const next = await screen.findByRole('button', { name })

  await waitFor(() => expect(next).toBeEnabled())
  next.focus()
  fireEvent.click(next)
}

test('评论演示按实际正文走完选字、发送和高亮，关闭后回焦并只记录本账户', async () => {
  const entry = await openGuide()

  await advance('下一步')
  await advance('评论')
  expect(await screen.findByText('666')).toBeVisible()
  await advance('下一步')
  expect(await screen.findByText('评论和原文连在一起')).toBeVisible()
  await advance('完成')
  expect(entry).toHaveFocus()
  expect(store.getState().dismissed).toEqual({ account: ['comments'] })
  expect(store.getState().active).toBeNull()
})

test('无关折叠状态变化不重扫页面，隐藏和恢复引导入口仍会更新', async () => {
  const entry = document.createElement('button')
  const other = document.createElement('div')

  entry.id = 'guide-entry'
  root.append(entry, other)

  const { result } = renderHook(() =>
    useGuideAnchor('#guide-entry', true, 'comments', 0),
  )

  expect(result.current.target).toBe(entry)

  const scan = vi.spyOn(document, 'querySelectorAll')

  await act(async () => {
    other.dataset.state = 'open'
  })

  expect(scan).not.toHaveBeenCalledWith('#guide-entry')
  scan.mockRestore()

  await act(async () => {
    entry.hidden = true
  })

  expect(result.current.target).toBeNull()

  await act(async () => {
    entry.hidden = false
  })

  expect(result.current.target).toBe(entry)
})

test('手机引用演示返回上一步，重新打开画布后仍能划词', async () => {
  const canvas = document.createElement('aside')

  canvas.getAnimations = () => []
  canvas.innerHTML =
    '<header data-feature-guide-canvas-header></header><div data-feature-guide-preview-status="ready"><p data-comment-node-key="work">' +
    sentence +
    '</p></div>'

  root.append(canvas)

  root.insertAdjacentHTML(
    'beforeend',
    '<button id="assistant-canvas-trigger"></button><div data-composer></div>',
  )

  const { rerender } = render(<AssistantGuide canvas={canvas} />)

  await advance('看看')
  await screen.findByText('在画布里找到原文')
  await advance('下一步')
  await advance('演示引用')
  await screen.findByText('带着原文提问')
  rerender(<AssistantGuide canvas={null} />)
  canvas.remove()
  await advance('上一步')
  root.append(canvas)
  rerender(<AssistantGuide canvas={canvas} />)
  await screen.findByText('划出要修改的内容')
  await advance('演示引用')
  expect(await screen.findByText('带着原文提问')).toBeVisible()
})

test('缺少正文时提前结束，跳过隐藏和禁用的入口', async () => {
  root.innerHTML =
    '<button data-resume-comment-trigger hidden></button><button data-resume-comment-trigger disabled></button>'

  const entry = await openGuide()

  expect(findGuideTarget('[data-resume-comment-trigger]')).toBe(entry)
  expect(await screen.findByText('写好内容后，再划词评论')).toBeVisible()
  await advance('知道了')
  expect(store.getState().active).toBeNull()
})

test.each([true, false])(
  '普通动效下演示评论可提前发送或自动发送（提前发送 %s），切换分类不重复完成',
  async (manual) => {
    media.reduced = false

    const ready = vi.fn()
    const close = vi.fn()

    render(
      <CommentDemo
        phase='send'
        quote='选区'
        blocked={false}
        onClose={close}
        onReady={ready}
      />,
    )

    const send = await screen.findByRole('button', { name: '发送' })

    if (manual) fireEvent.click(send)

    const finish = () =>
      act(() => {
        gsap.globalTimeline
          .getChildren()
          .forEach((animation) => animation.totalProgress(1))
      })

    finish()
    finish()
    await screen.findByText('666')
    expect(ready).toHaveBeenCalledOnce()

    const [open, resolved] = screen.getAllByRole('tab')

    fireEvent.mouseDown(resolved, { button: 0 })
    await screen.findByText('还没有已解决的评论')
    fireEvent.mouseDown(open, { button: 0 })
    await screen.findByText('666')
    finish()
    expect(ready).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: '关闭评论演示' }))
    expect(close).toHaveBeenCalledOnce()
  },
)

test('切步等待新目标，弹层遮挡时暂停，切换简历后从入口重新开始', async () => {
  const first = document.createElement('button')

  first.dataset.guideEntry = ''
  root.append(first)

  const onStop = vi.fn()

  const steps = ['[data-guide-entry]', '[data-guide-detail]'].map((target) => ({
    target,
    title: target,
    description: target,
  }))

  const { result, rerender } = renderHook(
    (contextKey: string) =>
      useFeatureGuide({
        id: 'comments',
        enabled: true,
        contextKey,
        steps,
        onStop,
      }),
    { initialProps: 'first' },
  )

  await waitFor(() => expect(result.current.active).toBe(true))
  expect(result.current.target).toBe(first)
  act(() => result.current.next())
  await waitFor(() => expect(result.current.index).toBe(1))
  expect(result.current.target).toBe(first)
  expect(result.current.targetIndex).toBe(0)

  const detail = document.createElement('button')

  detail.dataset.guideDetail = ''
  root.append(detail)
  await waitFor(() => expect(result.current.target).toBe(detail))
  expect(result.current.targetIndex).toBe(1)

  const layer = document.createElement('div')

  layer.dataset.slot = 'dialog-content'

  vi.spyOn(layer, 'getClientRects').mockReturnValue([
    page,
  ] as unknown as DOMRectList)

  root.append(layer)
  await waitFor(() => expect(result.current.suspended).toBe(true))
  layer.remove()
  await waitFor(() => expect(result.current.target).toBe(detail))

  rerender('second')
  await waitFor(() => expect(result.current.target).toBe(first))
  expect(result.current.index).toBe(0)
  expect(onStop).toHaveBeenCalledWith('context')
  expect(store.getState().dismissed).toEqual({})
})
