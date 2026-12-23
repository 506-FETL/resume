import { it, expect } from 'vitest'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import { validateTemplateDefinition as validate } from '../constraints/validate'
import { isSafeTemplatePath } from '../constraints/svg-path'
import type {
  TemplateNode,
  TemplateDefinition,
} from '@/modules/template/contracts/definition'
import {
  createTemplateStyleEnvironment,
  resolveLayoutStyle,
  resolveTemplateStyle,
} from '../styles/styles'

import { template } from './minimal-definition'

it('图形路径只接受完整且坐标受限的数值指令，包括多组椭圆弧', () => {
  expect(
    isSafeTemplatePath('M0,1 L+.5 -2 A 2 3 0 1 0 20 30 1 2 60 0 1 5 6 Z'),
  ).toBe(true)

  for (const path of [
    '',
    'H3',
    'M 0 0<',
    'M1',
    'M1 2 X3',
    'M4097 0',
    'M0 0 Z1',
    'M0 0 A 1 2 3 4 5 6 7',
    'M0 0 A -1 0 0 0 1 1 2',
  ])
    expect(isSafeTemplatePath(path)).toBe(false)
})

it('正文、图形和字段必须在有效作用域中，命名样式不能裁掉正文', () => {
  const cases: [TemplateNode, string][] = [
    [{ id: 'n', type: 'text' }, '必须且只能'],
    [{ id: 'n', type: 'text', text: '标题', format: 'pad2' }, '需要绑定'],
    [{ id: 'n', type: 'text', text: '标题', style: 'fixed' }, '固定高度'],
    [{ id: 'n', type: 'text', text: '标题', style: 'rotate' }, '旋转'],
    [{ id: 'n', type: 'text', text: '标题', style: 'missing' }, '命名样式'],
    [
      {
        id: 'n',
        type: 'text',
        text: '标题',
        when: { binding: 'profile', operator: 'equals' },
      },
      '需要 value',
    ],
    [{ id: 'n', type: 'field', binding: 'item.title' }, '作用域'],
    [
      {
        id: 'n',
        type: 'box',
        layout: 'row',
        children: [],
        decoration: [{ kind: 'circle', cx: 1, cy: 2, radius: 1 }],
      },
      'viewBox',
    ],
    [{ id: 'n', type: 'image', asset: 'missing', alt: '图片' }, '缺少素材'],
    [{ id: 'n', type: 'blocks' }, '模块配方'],
    [{ id: 'n', type: 'photo', sectionTarget: 'basics' }, '文档容器'],
    [
      {
        id: 'n',
        type: 'repeat',
        layout: 'row',
        source: 'profile.contact',
        fieldKeys: ['phone', 'phone'],
        children: [],
      },
      '不可重复',
    ],
    [
      {
        id: 'n',
        type: 'repeat',
        layout: 'row',
        source: 'profile.contact',
        fieldKeys: ['name'],
        children: [],
      },
      '未知的字段',
    ],
  ]

  for (const [node, message] of cases) {
    const t = template()

    t.document = [node]
    expect(() => validate(t)).toThrow(message)
  }
})

it('交错和富文本样式需要声明能力，列表内部使用对应的条目作用域', () => {
  const t = template()

  const rich: TemplateNode = {
    id: 'rich',
    type: 'richText',
    binding: 'item.description',
    elementStyles: { p: 'normal' },
  }

  const field: TemplateNode = {
    id: 'title',
    type: 'field',
    binding: 'item.title',
    when: { binding: 'item.parity', operator: 'equals', value: 'even' },
  }

  const repeat: TemplateNode = {
    type: 'repeat',
    id: 'list',
    source: 'block.items',
    layout: 'row',
    children: [field, rich],
  }

  t.contentByKind.experience = [repeat]
  expect(() => validate(t)).toThrow('item-parity')
  t.capabilities.push('item-parity')
  field.when!.value = 'wrong'
  expect(() => validate(t)).toThrow('odd')
  field.when!.value = 'odd'
  expect(() => validate(t)).toThrow('rich-text-styles')
  t.capabilities.push('rich-text-styles')
  rich.elementStyles!.p = 'absent'
  expect(() => validate(t)).toThrow('缺少富文本')
  rich.elementStyles!.p = 'fixed'
  expect(() => validate(t)).toThrow('固定高度')
  rich.elementStyles!.p = 'normal'
  expect(() => validate(t)).not.toThrow()
  repeat.fieldOrder = ['name']
  expect(() => validate(t)).toThrow('字段排序')

  t.section = [
    {
      id: 'shape',
      type: 'shape',
      binding: 'section.key',
      shapes: [],
      viewBox: [0, 0, 10, 10],
    },
  ]

  expect(() => validate(t)).toThrow('图形映射')
})

it('区域路由与布局 ID 唯一，容量限制覆盖深度、字节、节点和背景点阵', () => {
  const checks: [(t: TemplateDefinition) => void, string][] = [
    [(t) => (t.page.regions = []), 'remaining'],
    [
      (t) => t.page.regions.push({ id: 'main', width: 1, sections: [] }),
      '重复区域',
    ],
    [
      (t) =>
        t.page.regions.push({ id: 'side', width: 1, sections: ['basics'] }),
      '无法路由',
    ],
    [
      (t) =>
        t.page.regions.push({
          id: 'side',
          width: 1,
          sections: ['work_experience', 'work_experience'],
        }),
      '重复路由',
    ],
    [(t) => t.document.push({ type: 'sections', id: 'more' }), '消费一次'],
    [(t) => t.document.push({ type: 'photo', id: 'blocks' }), '重复布局'],
    [
      (t) =>
        t.document.push({
          type: 'text',
          id: 'large',
          text: '字'.repeat(90000),
        }),
      '大小预算',
    ],
    [(t) => t.capabilities.push('future'), '尚未支持'],
    [
      (t) =>
        (t.document = Array.from({ length: 513 }, (_, i) => ({
          type: 'photo',
          id: String(i),
        }))),
      '数量预算',
    ],
    [
      (t) => {
        for (let i = 0; i < 18; i++)
          t.document = [
            { type: 'box', id: 'n' + i, layout: 'stack', children: t.document },
          ]
      },
      '深度预算',
    ],
    [
      (t) =>
        (t.page.pattern = {
          kind: 'dots',
          color: '#cccccc',
          radius: 2,
          spacing: 2,
          opacity: 1,
        }),
      '半径',
    ],
    [
      (t) =>
        (t.page.pattern = {
          kind: 'dots',
          color: '#cccccc',
          radius: 1,
          spacing: 2,
          opacity: 1,
        }),
      '渲染预算',
    ],
  ]

  for (const [mutate, message] of checks) {
    const value = template()

    mutate(value)
    expect(() => validate(value)).toThrow(message)
  }
})

it('样式按物理单位、主题色和有界数值解析，网格和折行分别布局', () => {
  const t = template()
  const env = createTemplateStyleEnvironment(t, DEFAULT_RESUME_APPEARANCE)

  expect(
    resolveTemplateStyle(
      {
        fontSize: { token: 'fontSize', factor: 2, add: 1 },
        marginTop: -300,
        lineHeight: 1.4,
        color: { token: 'accent' },
        borderTopWidth: 1,
        width: 5000,
        textAlign: 'left',
        columns: [2, 1],
        boxShadow: {
          x: 0,
          y: 1,
          blur: 2,
          spread: 3,
          color: '#112233',
          opacity: 0.5,
        },
      },
      env,
    ),
  ).toEqual({
    fontSize: DEFAULT_RESUME_APPEARANCE.font.fontSize * 2 + 1 + 'px',
    marginTop: '-256px',
    lineHeight: 1.4,
    color: '#445566',
    borderTopWidth: '1px',
    borderStyle: 'solid',
    width: '4096px',
    textAlign: 'left',
    gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)',
    boxShadow: '0px 1px 2px 3px #11223380',
  })

  expect(resolveLayoutStyle('grid').display).toBe('grid')
  expect(resolveLayoutStyle('wrap').flexWrap).toBe('wrap')
})
