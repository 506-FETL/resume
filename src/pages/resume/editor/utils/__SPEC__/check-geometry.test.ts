// @vitest-environment jsdom
import { test, expect, vi, afterEach } from 'vitest'
import { fieldKey, locateCheckGeometry } from '../check-geometry'
import type { CheckTarget } from '@/modules/optimization/domain/checks/types'
import { checkResumeLayout } from '@/modules/optimization/adapters/checks/layout'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'

const target: CheckTarget = {
  section: 'work_experience',
  entryId: 'a',
  path: '/items/@a/workInfo',
  quote: '正文',
}

const original = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getClientRects',
)

afterEach(() => {
  if (original)
    Object.defineProperty(Range.prototype, 'getClientRects', original)
  else Reflect.deleteProperty(Range.prototype, 'getClientRects')
})

function setup(rects: DOMRect[]) {
  const root = document.createElement('div')

  root.innerHTML = `<div data-resume-page-index="0">
 <div data-resume-region-viewport>
 <div data-resume-page-clip data-section="work_experience">
 <h2>工作经历</h2>
 <p data-comment-node-key="work_experience/a/content">正文<br>尾部<b>正</b>文<script>正文</script></p>
 </div></div></div>`
  root.scrollTop = 50
  root.scrollLeft = 10

  const clip = root.querySelector<HTMLElement>('[data-resume-page-clip]')!
  const item = root.querySelector('p')!

  Object.defineProperty(clip, 'offsetWidth', { value: 100 })

  vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(2, 10, 150, 120),
  )

  vi.spyOn(clip, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(20, 30, 100, 90),
  )

  vi.spyOn(clip.parentElement!, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(12, 20, 100, 110),
  )

  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: () => rects,
  })

  return { root, clip, item }
}

test('高亮只取真实页面与可见区域的交集，重复词跨节点仍按序定位', () => {
  const { root } = setup([
    new DOMRect(10, 25, 150, 20),
    new DOMRect(0, 0, 1, 1),
  ])

  const view = locateCheckGeometry(root, root, { ...target, occurrence: 1 })

  expect(view.text.map((t) => t.range.toString())).toEqual(['正', '文'])

  expect(view.rects).toEqual([
    { id: 'work_experience/a/content:0', x: 28, y: 70, width: 92, height: 15 },
  ])

  expect(
    locateCheckGeometry(root, root, { ...target, occurrence: 2 }).rects,
  ).toEqual([])

  expect(
    locateCheckGeometry(root, root, { ...target, quote: '' }).text,
  ).toEqual([])
})

test.each(['data-resume-measurement-source', 'data-resume-hidden-page'])(
  '不高亮隐藏副本 %s',
  (attr) => {
    const { root, clip } = setup([new DOMRect(20, 30, 40, 18)])

    clip.setAttribute(attr, '')

    expect(locateCheckGeometry(root, root, target)).toEqual({
      text: [],
      rects: [],
    })
  },
)

test('日期、教育组合项、技能和自定义字段定位到实际纸面节点', () => {
  expect(fieldKey({ ...target, path: '/items/@a/workDuration/0' })).toBe(
    'duration',
  )

  expect(
    fieldKey({
      ...target,
      section: 'edu_background',
      path: '/items/@a/degree',
    }),
  ).toBe('professionalDegree')

  expect(
    fieldKey({
      ...target,
      section: 'skill_specialty',
      path: '/skills/@a/label',
    }),
  ).toBe('skill')

  expect(
    fieldKey({
      section: 'basics',
      path: '/customFields/1/value',
      quote: '内容',
    }),
  ).toBe('customFields.1')
})

test('只有越过可见页边界和页尾标题的实际测量证据才触发排版建议', () => {
  const doc = buildResumeSnapshot({
    templateBinding: {
      source: 'official',
      templateId: 'default',
      templateVersion: 3,
    },
    work_experience: { items: [{ entryId: 'a', workInfo: '正文' }] },
  })

  doc.font = { ...doc.font, fontSize: 11 }
  doc.spacing = { ...doc.spacing, lineHeight: 1.2 }

  const { root, item } = setup([new DOMRect(15, 32, 100, 18)])

  vi.spyOn(root.querySelector('h2')!, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(20, 95, 60, 20),
  )

  vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(20, 121, 50, 20),
  )

  const style = ['layout:font-size', 'layout:line-height']

  doc.basics.photo = { width: 10, height: 10, dataUrl: '私有照片' }

  const issues = checkResumeLayout(doc)

  expect(issues.map((x) => x.id)).toEqual(style)
  expect(issues[0].signature).not.toContain('私有照片')
  doc.font.fontSize = 10
  expect(checkResumeLayout(doc)[0].signature).not.toBe(issues[0].signature)

  expect(checkResumeLayout(doc, root).map((x) => x.id)).toEqual([
    ...style,
    'layout:clipped',
    'layout:orphan-heading',
  ])
})
