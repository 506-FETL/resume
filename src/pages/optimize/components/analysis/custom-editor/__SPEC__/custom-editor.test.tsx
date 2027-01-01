// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { buildFallbackSuggestion } from '@/modules/optimization/domain/ats/result/fallback-suggestion'
import type { Suggestion, ValueType, AfterValue } from '@/pages/optimize/types'
import CustomEditor from '..'
import SuggestionEditCard, { ValueEditor } from '../card'
import { SuggestionCompareCard, SuggestionValueRenderer } from '../renderer'

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('@/modules/resume/rich-text/simple/simple-editor', () => ({
  SimpleEditor: ({
    content,
    onChange,
  }: {
    content: string
    onChange: (editor: { getHTML: () => string; getText: () => string }) => void
  }) => (
    <textarea
      aria-label='建议内容'
      value={content}
      onChange={(event) => {
        const text = event.currentTarget.value

        onChange({ getHTML: () => '<p>' + text + '</p>', getText: () => text })
      }}
    />
  ),
}))

const suggestion: Suggestion = {
  kind: 'replace_text',
  valueType: 'html_string',
  locate: {
    path: 'self_evaluation.content',
    sectionLabel: '自我评价',
    itemLabel: null,
    fieldLabel: '内容',
  },
  before: '<p>参与研发</p>',
  after: '<p>待补充：项目名称</p>',
  fixed: false,
  reason: '写明具体项目',
  requiresUserInput: true,
}

const button = (name: string) => screen.getByRole('button', { name })

it('建议中的待补充标识随用户输入更新，确认传回当前内容，还原清除选择', async () => {
  const onChange = vi.fn(),
    onOk = vi.fn(),
    onReset = vi.fn()

  const view = (item: Suggestion) => (
    <SuggestionEditCard
      suggestion={item}
      {...{ onChange, onOk, onReset }}
      isModified={item !== suggestion}
    />
  )

  const { rerender } = render(view(suggestion))

  expect(screen.getByText('参与研发')).toBeInTheDocument()
  fireEvent.click(button('编辑'))

  const editor = await screen.findByRole('textbox')

  fireEvent.change(editor, { target: { value: '开发待补充：系统' } })

  expect(onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ requiresUserInput: true }),
  )

  fireEvent.change(editor, { target: { value: '开发审批系统' } })

  const next = {
    ...suggestion,
    after: '<p>开发审批系统</p>',
    requiresUserInput: false,
  }

  expect(onChange).toHaveBeenLastCalledWith(next)
  rerender(view(next))
  expect(screen.getByText('已修改')).toBeInTheDocument()
  fireEvent.click(button('确定'))
  expect(onOk).toHaveBeenCalledExactlyOnceWith([next])
  fireEvent.click(button('还原'))
  expect(onReset).toHaveBeenCalledOnce()
  expect(onOk).toHaveBeenLastCalledWith([])
})

it('单条还原只替换对应建议，全部还原回传初始列表，已修复项不再可编辑', () => {
  const second = { ...suggestion, reason: '第二条', fixed: true }
  const original = [suggestion, second]
  const changes = original.map((item) => ({ ...item, after: '改写' }))
  const onChange = vi.fn()

  render(
    <CustomEditor
      suggestions={changes}
      originalSuggestions={original}
      onChange={onChange}
    />,
  )

  expect(button('已修复')).toBeInTheDocument()
  fireEvent.click(button('还原'))
  expect(onChange).toHaveBeenLastCalledWith([suggestion, changes[1]])
  fireEvent.click(button('全部还原'))
  expect(onChange).toHaveBeenLastCalledWith(original)
})

it('数值跳过清空状态，布尔值和纯文本原样回传', () => {
  const change = vi.fn()

  const view = (valueType: ValueType, value: AfterValue) => (
    <ValueEditor valueType={valueType} value={value} onChange={change} />
  )

  const { rerender } = render(view('number', 10))
  const input = screen.getByRole('spinbutton')

  fireEvent.change(input, { target: { value: '' } })
  expect(change).not.toHaveBeenCalled()
  fireEvent.change(input, { target: { value: '0' } })
  expect(change).toHaveBeenLastCalledWith(0)
  rerender(view('boolean', false))
  fireEvent.click(screen.getByRole('checkbox', { name: '否' }))
  expect(change).toHaveBeenLastCalledWith(true)
  rerender(view('string', '原文'))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '更改' } })
  expect(change).toHaveBeenLastCalledWith('更改')
})

it('对象数组按索引更新选中项并保持其余字段', () => {
  const change = vi.fn()

  const values = [
    { label: '工作室', site: '北京' },
    { label: '分部', site: '深圳' },
  ]

  const { rerender } = render(
    <ValueEditor valueType='object_array' value={values} onChange={change} />,
  )

  fireEvent.change(screen.getByDisplayValue('深圳'), {
    target: { value: '广州' },
  })

  expect(change).toHaveBeenCalledWith([
    values[0],
    { label: '分部', site: '广州' },
  ])

  expect(values[1].site).toBe('深圳')

  rerender(
    <ValueEditor valueType='object' value={values[0]} onChange={change} />,
  )

  fireEvent.change(screen.getByDisplayValue('北京'), {
    target: { value: '上海' },
  })

  expect(change).toHaveBeenLastCalledWith({ label: '工作室', site: '上海' })
})

const skill = {
  label: 'React',
  proficiencyLevel: '熟练',
  displayType: 'percentage',
  entryId: 'skill',
}

it('单个技能变更后仍为对象，列表变更保留数组', async () => {
  const change = vi.fn()

  const { rerender } = render(
    <ValueEditor valueType='skill_item' value={skill} onChange={change} />,
  )

  fireEvent.keyDown(screen.getAllByRole('combobox')[0], { key: 'Enter' })
  fireEvent.click(await screen.findByRole('option', { name: '精通' }))

  expect(change).toHaveBeenLastCalledWith({
    ...skill,
    proficiencyLevel: '精通',
  })

  rerender(
    <ValueEditor valueType='skill_list' value={[skill]} onChange={change} />,
  )

  fireEvent.click(button('移除技能 React'))
  expect(change).toHaveBeenLastCalledWith([])
})

it('没有改写内容时，空白起止日期能直接补填并采纳', async () => {
  const date = buildFallbackSuggestion(
    {
      locate: {
        ...suggestion.locate,
        path: 'work_experience.items.0.workDuration',
      },
      rawValue: ['', ''],
    },
    '补充工作时间',
  )

  const onChange = vi.fn()

  render(
    <SuggestionEditCard
      suggestion={date}
      onChange={onChange}
      onReset={vi.fn()}
      isModified={false}
    />,
  )

  fireEvent.click(button('编辑'))
  fireEvent.click(await screen.findByRole('button', { name: '选择开始时间' }))

  const today = new Date()
  const first = today.getFullYear() + '年' + (today.getMonth() + 1) + '月1日'

  fireEvent.click(
    await screen.findByRole('button', { name: new RegExp(first) }),
  )

  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onChange.mock.lastCall?.[0].requiresUserInput).toBe(true)
  fireEvent.click(screen.getByRole('checkbox', { name: '至今' }))

  expect(onChange.mock.lastCall?.[0]).toMatchObject({
    after: [expect.stringMatching(/-01$/), '至今'],
    requiresUserInput: false,
  })
})

it('日期预览标出缺失的起始日期和至今，编辑时可分别修改', () => {
  const change = vi.fn()

  const { rerender } = render(
    <SuggestionCompareCard
      valueType='date_range'
      before={['', '2024.12']}
      after={['2025.01', '']}
    />,
  )

  for (const text of ['未填', '2024.12', '2025.01', '至今'])
    expect(screen.getByText(text)).toBeInTheDocument()

  rerender(
    <ValueEditor
      valueType='date_range'
      value={['2025-01-01', '']}
      onChange={change}
    />,
  )

  fireEvent.click(screen.getByRole('checkbox', { name: '至今' }))
  expect(change).toHaveBeenCalledWith(['2025-01-01', '至今'])
})

it('预览保留技能等级、证书、兴趣和非空属性，忽略空字段', () => {
  const view = (valueType: ValueType, value: AfterValue) => (
    <SuggestionValueRenderer
      valueType={valueType}
      value={value}
      variant='after'
    />
  )

  const { rerender } = render(view('skill_item', skill))

  expect(screen.getByText('熟练')).toBeInTheDocument()
  rerender(view('skill_list', [skill]))
  expect(screen.getByText('React')).toBeInTheDocument()
  rerender(view('object', { label: '南京', other: '', active: true }))
  expect(screen.getByText('南京')).toBeInTheDocument()
  expect(screen.getByText('是')).toBeInTheDocument()
  expect(screen.queryByText(/other/)).toBeNull()
  rerender(view('object_array', [{ title: '企业软件' }]))
  expect(screen.getByText('企业软件')).toBeInTheDocument()
  rerender(view('certificate_list', [{ name: 'CET-6' }]))
  expect(screen.getByText('CET-6')).toBeInTheDocument()
  rerender(view('string_array', ['摄影']))
  expect(screen.getByText('摄影')).toBeInTheDocument()
  rerender(view('object', { title: '' }))
  expect(screen.getByText('空')).toBeInTheDocument()
})

it('按字段类型分配标签和证书编辑器，移除唯一项返回空列表', () => {
  const change = vi.fn()

  const { rerender } = render(
    <ValueEditor valueType='string_array' value={['摄影']} onChange={change} />,
  )

  fireEvent.click(button('移除 摄影'))
  expect(change).toHaveBeenCalledWith([])

  rerender(
    <ValueEditor
      valueType='certificate_list'
      value={[{ name: 'CET-6' }]}
      onChange={change}
    />,
  )

  fireEvent.click(button('移除证书 CET-6'))
  expect(change).toHaveBeenCalledTimes(2)
  expect(change).toHaveBeenLastCalledWith([])
})
