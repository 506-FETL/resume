// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import {
  commentDomGraphemeOffsetToPoint as point,
  commentDomPointToGraphemeOffset as offset,
} from '@/features/resume-comments/anchors/dom-projection'
import { commentAnchorToRange } from '@/features/resume-comments/hooks/use-highlight-geometry'

function block(html: string) {
  const p = document.createElement('p')

  p.dataset.commentNodeKey = 'work/id/text'
  p.dataset.commentBlockOrdinal = '0'
  p.innerHTML = html

  return p
}

test('长段末尾的批注定位不逐字克隆 DOM，改动原文后仍能重定位', () => {
  const p = block('项目'.repeat(100) + '<strong>维护👩‍💻</strong>系统')
  const clone = vi.spyOn(Range.prototype, 'cloneContents')

  const anchor = {
    nodeKey: 'work/id/text',
    startGraphemeOffset: 200,
    endGraphemeOffset: 205,
    blockOrdinal: 0,
    exactQuote: '维护👩‍💻系统',
    prefix: '项目',
    suffix: '',
    nodeTextHash: '',
    createdAtContentHash: '',
  }

  const current = commentAnchorToRange(p, anchor)

  expect(current?.range.toString()).toBe(anchor.exactQuote)

  expect(current?.range.startContainer).toBe(
    p.querySelector('strong')!.firstChild,
  )

  expect(current?.range.endContainer).toBe(p.lastChild)
  p.prepend('新增')

  const moved = commentAnchorToRange(p, anchor)

  expect(moved?.range.toString()).toBe(anchor.exactQuote)
  expect(moved?.anchor.startGraphemeOffset).toBe(202)
  expect(clone).not.toHaveBeenCalled()
})

test('起点靠后，终点靠前，保留首尾、换行和内联节点的边界', () => {
  const p = block('甲<b>👩‍💻</b><br>乙')
  const first = p.firstChild
  const emoji = p.querySelector('b')!.firstChild

  expect(point(p, 0, 'start')).toEqual({ container: first, offset: 0 })
  expect(point(p, 0, 'end')).toEqual({ container: p, offset: 0 })
  expect(point(p, 1, 'start')).toEqual({ container: emoji, offset: 0 })
  expect(point(p, 1, 'end')).toEqual({ container: first, offset: 1 })
  expect(point(p, 2, 'start')).toEqual({ container: p, offset: 2 })
  expect(point(p, 2, 'end')).toEqual({ container: emoji, offset: 5 })
  expect(point(p, 3, 'end')).toEqual({ container: p, offset: 3 })
  expect(point(p, 4, 'start')).toEqual({ container: p, offset: 4 })
  expect(point(p, 4, 'end')).toEqual({ container: p.lastChild, offset: 1 })

  for (const index of [-1, 1.5, 5]) expect(point(p, index, 'end')).toBeNull()
})

test.each([
  ['  甲   乙 ', 3],
  ['e\u0301<b>甲</b>乙', 3],
  ['甲 <br> 乙', 3],
  ['中🇨🇳文', 3],
  ['e<b>\u0301</b>甲乙', 3],
  ['👩<b>‍💻</b>甲乙', 3],
  ['甲<b>乙</b>丙', 3],
] as const)('归一化后正反映射一致 %s', (html, size) => {
  const p = block(html)

  for (let i = 0; i <= size; i++) {
    for (const side of ['start', 'end'] as const) {
      const target = point(p, i, side)!

      expect(offset(p, target.container, target.offset)).toBe(i)
    }
  }
})

test('跨段批注保留两端，多处重复原文无上下文时不猜位置', () => {
  const node = document.createElement('section')
  const first = block('甲乙')
  const second = block('丙丁')

  delete first.dataset.commentNodeKey
  delete second.dataset.commentNodeKey
  node.dataset.commentNodeKey = 'work/id/text'
  second.dataset.commentBlockOrdinal = '1'
  node.append(first, second)

  const anchor = {
    nodeKey: 'work/id/text',
    startGraphemeOffset: 1,
    endGraphemeOffset: 4,
    blockOrdinal: 0,
    exactQuote: '乙\n丙',
    prefix: '甲',
    suffix: '丁',
    nodeTextHash: '',
    createdAtContentHash: '',
  }

  const result = commentAnchorToRange(node, anchor)

  expect(result?.range.startContainer).toBe(first.firstChild)
  expect(result?.range.endContainer).toBe(second.firstChild)
  expect(result?.range.toString()).toBe('乙丙')

  expect(
    commentAnchorToRange(block('甲乙甲乙'), {
      ...anchor,
      exactQuote: '甲乙',
      prefix: '',
      suffix: '',
    }),
  ).toBeNull()
})
