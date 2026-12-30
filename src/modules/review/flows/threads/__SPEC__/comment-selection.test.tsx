// @vitest-environment jsdom
import { act, fireEvent, renderHook } from '@testing-library/react'
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import { ResumeCommentContext } from '../comment-context'
import { useCommentSelection } from '../hooks/use-comment-selection'
import { rangeToVisiblePageRects } from '@/modules/review/ui/anchors/geometry'
import {
  graphemeOffsetToTextPoint,
  graphemeOffsetToUtf16Offset,
  textPointToGraphemeOffset,
  utf16OffsetToGraphemeOffset,
} from '@/modules/review/domain/anchors/graphemes'
import {
  compareAnchorOverlap,
  resolveCommentSelection,
} from '@/modules/review/ui/anchors/selection'
import { bootstrap, anchor, share } from './fixtures'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store'

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    auth: {
      onAuthStateChange: vi.fn(),
      getSession: async () => ({ data: { session: null } }),
    },
  },
}))

let root: HTMLElement
let paragraph: HTMLElement
let range: Range

beforeEach(() => {
  vi.useFakeTimers()
  root = document.createElement('main')
  root.innerHTML =
    '<section data-resume-page-index="2" data-resume-scale="0.5"><article data-resume-page-viewport><p data-comment-node-key="work" data-comment-block-ordinal="0">开发<strong>系统</strong></p><p data-comment-node-key="other" data-comment-block-ordinal="0">其他</p></article></section>'

  document.body.append(root)
  paragraph = root.querySelector('p')!
  range = document.createRange()
  range.setStart(paragraph.firstChild!, 0)
  range.setEnd(paragraph.querySelector('strong')!.firstChild!, 2)

  vi.spyOn(
    root.querySelector('section')!,
    'getBoundingClientRect',
  ).mockReturnValue(new DOMRect(10, 20, 200, 300))

  vi.spyOn(
    root.querySelector('article')!,
    'getBoundingClientRect',
  ).mockReturnValue(new DOMRect(20, 30, 180, 280))

  Object.assign(Range.prototype, {
    getClientRects(this: Range) {
      return this.startContainer === paragraph.firstChild
        ? [new DOMRect(15, 35, 25, 10)]
        : [new DOMRect(41, 35, 25, 10), new DOMRect(10, 330, 50, 12)]
    },
  })

  window.getSelection()!.addRange(range)
})

afterEach(() => {
  window.getSelection()?.removeAllRanges()
  root.remove()
  Reflect.deleteProperty(Range.prototype, 'getClientRects')
  vi.useRealTimers()
})

function setup() {
  const store = createResumeCommentStore()
  const { client, prepareActor } = createCommentSession(share)

  store.getState().replaceScope(bootstrap())

  const onInvalidSelection = vi.fn()

  const { result } = renderHook(
    () =>
      useCommentSelection({
        rootRef: { current: root },
        documentHash: 'doc',
        enabled: true,
        onInvalidSelection,
      }),
    {
      wrapper: ({ children }) => (
        <ResumeCommentContext
          value={{
            client,
            prepareActor,
            store,
            refreshThreads: async () => {},
          }}
        >
          {children}
        </ResumeCommentContext>
      ),
    },
  )

  return {
    result,
    onInvalidSelection,
    selection: () => store.getState().selection,
  }
}

function settle() {
  act(() => {
    vi.advanceTimersByTime(200)
  })
}

test('文字高亮按可见区域裁剪、合并行内节点、还原纸面比例，跳过测量副本', () => {
  expect(rangeToVisiblePageRects(range)).toEqual([
    { pageIndex: 2, x: 20, y: 30, width: 92, height: 20 },
  ])

  root.setAttribute('data-resume-measurement-source', 'true')
  expect(rangeToVisiblePageRects(range)).toEqual([])
})

test('拖动中不显示评论入口，放开后延迟读取，晚到的原生选词事件仍可完成', () => {
  const { selection, result } = setup()

  fireEvent.pointerDown(paragraph)
  fireEvent(document, new Event('selectionchange'))
  settle()
  expect(selection()).toBeNull()
  fireEvent.pointerUp(document)
  fireEvent(paragraph, new Event('selectstart', { bubbles: true }))
  fireEvent(document, new Event('selectionchange'))
  expect(selection()).toBeNull()
  settle()

  expect(selection()).toMatchObject({
    originalPageIndex: 2,
    exactQuote: '开发系统',
    anchor: { createdAtContentHash: 'doc', nodeKey: 'work' },
  })

  result.current.clearSelection()
  expect(window.getSelection()!.rangeCount).toBe(0)
  expect(selection()).toBeNull()
})

test('键盘选区和跨字段边界按实际文字判断，超出分享授权字段时不允许引用', () => {
  const { selection, onInvalidSelection } = setup()
  const other = root.querySelectorAll('p')[1]

  range.setEnd(other.firstChild!, 0)
  fireEvent.keyDown(paragraph, { key: 'ArrowRight', shiftKey: true })
  fireEvent.keyUp(paragraph, { key: 'Shift' })
  settle()
  expect(selection()?.exactQuote).toBe('开发系统')
  range.setEnd(other.firstChild!, 1)
  fireEvent(document, new Event('selectionchange'))
  settle()
  expect(selection()).toBeNull()
  expect(onInvalidSelection).toHaveBeenCalledOnce()
  range.selectNodeContents(other)
  fireEvent.keyDown(paragraph, { key: 'a', metaKey: true })
  fireEvent.keyUp(paragraph, { key: 'a' })
  settle()
  expect(onInvalidSelection).toHaveBeenCalledTimes(2)
})

test.each(['Escape', 'blur', 'hidden'])(
  '%s 取消待稳定的选择，没有迟到入口',
  (reason) => {
    const { selection } = setup()

    fireEvent.pointerDown(paragraph)
    fireEvent.pointerUp(document)

    if (reason === 'Escape') fireEvent.keyDown(paragraph, { key: reason })
    else if (reason === 'blur') fireEvent.blur(window)
    else {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      fireEvent(document, new Event('visibilitychange'))
    }

    settle()
    expect(selection()).toBeNull()
  },
)

test('分散在多个文字节点的 emoji 和组合音符按一个字素定位', () => {
  const nodes = ['👩', '‍💻', 'e', '́末'].map((data) => ({ data }))
  const full = nodes.map((n) => n.data).join('')

  expect(utf16OffsetToGraphemeOffset(full, NaN)).toBe(0)
  expect(utf16OffsetToGraphemeOffset(full, 4)).toBe(0)
  expect(graphemeOffsetToUtf16Offset(full, 20)).toBe(full.length)
  expect(textPointToGraphemeOffset(nodes, nodes[1], 1)).toBe(0)

  for (let i = 0; i <= 3; i++) {
    const { textNode, utf16Offset } = graphemeOffsetToTextPoint(nodes, i)

    expect(textPointToGraphemeOffset(nodes, textNode, utf16Offset)).toBe(i)
  }

  expect(() => graphemeOffsetToTextPoint([], 0)).toThrow('no text nodes')

  expect(() => textPointToGraphemeOffset(nodes, { data: '' }, 0)).toThrow(
    'outside',
  )
})

test.each([
  [0, 2, 'exact'],
  [0, 1, 'contains'],
  [0, 4, 'contained_by'],
  [1, 4, 'partial'],
  [2, 3, 'none'],
] as const)('选区 [%s,%s) 和批注的重叠为 %s', (start, end, expected) => {
  expect(
    compareAnchorOverlap(anchor, {
      ...anchor,
      startGraphemeOffset: start,
      endGraphemeOffset: end,
    }),
  ).toBe(expected)

  expect(compareAnchorOverlap(anchor, { ...anchor, nodeKey: 'extra' })).toBe(
    'none',
  )
})

test('拒绝折叠、空白、缺少字段标识的选区，私用区字符正常定位，隐藏测量页仅能显式授权解析', () => {
  const read = () =>
    resolveCommentSelection(range, { documentHash: 'snapshot' })

  range.collapse()
  expect(read()).toBeNull()
  expect(rangeToVisiblePageRects(range)).toEqual([])
  paragraph.textContent = '   '
  range.selectNodeContents(paragraph)
  expect(read()).toBeNull()
  paragraph.textContent = '定位符\uE000\uE001\u{F0000}冲突'
  range.selectNodeContents(paragraph)
  expect(read()?.anchor.exactQuote).toBe(paragraph.textContent)
  paragraph.textContent = '合法选择'
  range.selectNodeContents(paragraph)
  paragraph.dataset.commentBlockOrdinal = '-1'
  expect(read()).toBeNull()
  paragraph.dataset.commentBlockOrdinal = '0'

  const page = paragraph.closest('section')!

  page.dataset.resumeMeasurementSource = 'true'
  expect(read()).toBeNull()
  page.dataset.commentPageVisibility = 'hidden'
  delete page.dataset.resumeMeasurementSource
  expect(read()).toBeNull()

  expect(
    resolveCommentSelection(range, {
      documentHash: 'snapshot',
      rejectHiddenPage: false,
    })?.anchor.exactQuote,
  ).toBe('合法选择')

  delete page.dataset.commentPageVisibility
  page.dataset.resumePageIndex = '-1'
  expect(rangeToVisiblePageRects(range)).toEqual([])
})
