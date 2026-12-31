// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { DiffStat, FieldDiffView } from '..'
import { fieldDiffStat } from '../compute-field-diff'

afterEach(cleanup)

it('自定义字段没有条目编号，仍逐项展示修改并与消息徽标一致', () => {
  const note = { label: '备注', value: '保留' }
  const before = { customFields: [{ label: '作品集', value: '旧地址' }, note] }
  const after = { customFields: [{ label: '作品集', value: '新地址' }, note] }
  const stats = fieldDiffStat('basics', before, after)

  expect(stats).toEqual({ additions: 1, deletions: 1 })

  render(
    <>
      <FieldDiffView sectionKey='basics' before={before} after={after} />
      <DiffStat {...stats!} />
    </>,
  )

  for (const text of ['自定义字段 #1 · 内容', '旧地址', '新地址', '+1', '-1'])
    expect(screen.getByText(text)).toBeInTheDocument()
  expect(screen.queryByText('保留')).toBeNull()
})

it('经历按编号匹配，重排相同文本不重复计数，只展示新增和移除的内容', () => {
  const first = { entryId: 'a', workInfo: '同一行\n同一行' }
  const second = { ...first, entryId: 'b', position: '开发' }
  const before = { items: [first, second] }

  const after = {
    items: [
      { ...second, position: '' },
      { ...first, companyName: '示例公司' },
    ],
  }

  expect(fieldDiffStat('work_experience', before, after)).toEqual({
    additions: 1,
    deletions: 1,
  })

  render(
    <FieldDiffView
      sectionKey='work_experience'
      before={before}
      after={after}
    />,
  )

  for (const text of [
    '工作经历 #1 · 职位',
    '工作经历 #2 · 公司名称',
    '开发',
    '示例公司',
  ])
    expect(screen.getByText(text)).toBeInTheDocument()
  expect(screen.queryByText(/同一行/)).toBeNull()
})

it('确认改名与描述时显示工具返回的两段原文', () => {
  render(
    <FieldDiffView
      sectionKey=''
      before={'名称：甲\n描述：旧描述'}
      after={'名称：乙\n描述：新描述'}
    />,
  )

  expect(screen.getByText('名称：甲 描述：旧描述')).toBeInTheDocument()
  expect(screen.getByText('名称：乙 描述：新描述')).toBeInTheDocument()
})

it('只调整条目顺序或显隐时，用户确认前也能看到区别', () => {
  const a = { entryId: 'a', companyName: '甲', hidden: true }
  const b = { entryId: 'b', companyName: '乙' }
  const before = { items: [a, b] }

  const { rerender } = render(
    <FieldDiffView
      sectionKey='work_experience'
      before={before}
      after={{ items: [b, a] }}
    />,
  )

  expect(screen.getByText('2 → 1')).toBeInTheDocument()

  rerender(
    <FieldDiffView
      sectionKey='work_experience'
      before={before}
      after={{ items: [{ ...a, hidden: false }, b] }}
    />,
  )

  expect(screen.getByText('隐藏')).toBeInTheDocument()
  expect(screen.getByText('显示')).toBeInTheDocument()
})

it('空值、内部标记和纯样式变化不展示增删统计', () => {
  const before = { name: null, hidden: false, description: '<p>说明</p>' }
  const after = { name: '', description: '说明' }

  expect(fieldDiffStat('basics', before, after)).toBeNull()

  expect(
    render(<DiffStat additions={0} deletions={0} />).container,
  ).toBeEmptyDOMElement()
})
