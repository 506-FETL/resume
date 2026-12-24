import { expect, it } from 'vitest'
import {
  normalizeCommentRichTextBlock,
  projectCommentNodes,
  projectCommentRichTextBlocks,
} from '../projection'

it('模板端只获得可见锚点且按节点键定位，富文本和评论遵守同一分块协议', () => {
  const nodes = projectCommentNodes(
    {
      basics: { name: '林晓' },
      visibility: { self_evaluation: true },
      self_evaluation: { content: '仅自己可见' },
    },
    '2026-03-01',
  )

  const values = [...nodes.values()]
  const name = values.find((node) => node.text === '林晓')

  expect(name).toBeDefined()
  expect(nodes.get(name!.nodeKey)).toBe(name)
  expect(values.map((node) => node.text)).not.toContain('仅自己可见')

  const html = '<p>参与   设计</p><ul><li>开发</li></ul>'

  expect(projectCommentRichTextBlocks(html).map((block) => block.text)).toEqual(
    [normalizeCommentRichTextBlock('参与   设计'), '开发'],
  )
})
