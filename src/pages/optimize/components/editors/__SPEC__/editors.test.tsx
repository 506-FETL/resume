// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi, onTestFinished } from 'vitest'
import CertificateListEditor from '../certificate-list-editor'
import SkillListEditor from '../skill-list-editor'
import StringArrayEditor from '../string-array-editor'
import DateRangeEditor from '../date-range-editor'
import ObjectEditor from '../object-editor'

const button = (name: string | RegExp) => screen.getByRole('button', { name })

function enter(text: string) {
  const input = screen.getByRole('textbox')

  fireEvent.change(input, { target: { value: text } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

it('技能选择预设或新增均创建条目标识，切换熟练度和显示方式保留原标识', async () => {
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})

  onTestFinished(() => scroll.mockRestore())

  const change = vi.fn()

  const view = () => (
    <SkillListEditor
      value={change.mock.lastCall?.[0] ?? []}
      onChange={change}
    />
  )

  const { rerender } = render(view())

  fireEvent.click(button('React'))

  const skill = change.mock.calls[0][0][0]

  expect(skill).toEqual({
    label: 'React',
    entryId: expect.any(String),
    proficiencyLevel: '熟练',
    displayType: 'percentage',
  })

  rerender(view())
  expect(screen.getByText('80%')).toBeInTheDocument()
  enter(' React ')
  expect(change).toHaveBeenCalledOnce()

  async function select(index: number, name: string) {
    fireEvent.keyDown(screen.getAllByRole('combobox')[index], { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name }))
    rerender(view())
  }

  await select(0, '精通')
  expect(screen.getByText('95%')).toBeInTheDocument()
  await select(1, '文字')

  expect(change.mock.lastCall?.[0]).toEqual([
    { ...skill, proficiencyLevel: '精通', displayType: 'text' },
  ])

  fireEvent.click(button('React'))
  expect(change).toHaveBeenLastCalledWith([])
  rerender(view())
  enter(' Rust ')

  expect(change.mock.lastCall?.[0][0]).toMatchObject({
    label: 'Rust',
    entryId: expect.any(String),
  })

  expect(change.mock.lastCall?.[0][0].entryId).not.toBe(skill.entryId)

  rerender(view())
  fireEvent.click(button('移除技能 Rust'))
  expect(screen.getByRole('textbox')).toHaveFocus()
  expect(change).toHaveBeenLastCalledWith([])
})

it('自定义证书去除首尾空格，预设可切换，单独移除时回焦输入框', () => {
  const change = vi.fn()

  const view = () => (
    <CertificateListEditor
      value={change.mock.lastCall?.[0] ?? []}
      onChange={change}
    />
  )

  const { rerender } = render(view())

  fireEvent.click(button('CET-4'))

  const preset = change.mock.calls[0][0][0]

  expect(preset).toMatchObject({ entryId: expect.any(String), name: 'CET-4' })
  rerender(view())
  enter('  CET-4 ')
  expect(change).toHaveBeenCalledOnce()
  enter('  软件设计师 ')

  expect(change.mock.lastCall?.[0]).toEqual([
    { entryId: expect.any(String), name: '软件设计师' },
    preset,
  ])

  expect(screen.getByRole('textbox')).toHaveValue('')
  rerender(view())
  fireEvent.click(button('移除证书 软件设计师'))
  expect(screen.getByRole('textbox')).toHaveFocus()
  expect(change).toHaveBeenLastCalledWith([preset])
  rerender(view())
  fireEvent.click(button('CET-4'))
  expect(change).toHaveBeenLastCalledWith([])
})

it('标签拒绝空白及重复内容，追加到末尾，移除后回焦', () => {
  const change = vi.fn()

  render(<StringArrayEditor value={['摄影', '旅行']} onChange={change} />)
  enter('  ')
  expect(button('添加一项')).toBeDisabled()
  enter(' 旅行 ')
  expect(change).not.toHaveBeenCalled()
  enter(' 阅读 ')
  expect(change).toHaveBeenCalledWith(['摄影', '旅行', '阅读'])
  fireEvent.click(button('移除 摄影'))
  expect(change).toHaveBeenLastCalledWith(['旅行'])
  expect(screen.getByRole('textbox')).toHaveFocus()
})

it('修改单个长短字段保留内部属性，隐藏内部字段的编辑入口', () => {
  const change = vi.fn()
  const data = { name: '姓名', content: '经历'.repeat(30), _source: '内部' }

  render(<ObjectEditor value={data} onChange={change} />)
  expect(screen.queryByDisplayValue('内部')).toBeNull()
  expect(screen.getByDisplayValue(data.content).tagName).toBe('TEXTAREA')

  for (const [key, value] of [
    ['name', data.name],
    ['content', data.content],
  ]) {
    fireEvent.change(screen.getByDisplayValue(value), {
      target: { value: '更新' },
    })

    expect(change).toHaveBeenLastCalledWith({ ...data, [key]: '更新' })
  }
})

it('起止日期分别回传，切换至今后禁用结束时间，取消只清空结束值', async () => {
  const change = vi.fn()

  const view = (end: string) => (
    <DateRangeEditor value={['2024-02-01', end]} onChange={change} />
  )

  const { rerender } = render(view('2024-05-07'))

  fireEvent.click(button('2024-02-01'))
  fireEvent.click(await screen.findByRole('button', { name: /2024年2月29日/ }))
  expect(change).toHaveBeenLastCalledWith(['2024-02-29', '2024-05-07'])
  fireEvent.keyDown(document, { key: 'Escape' })
  fireEvent.click(button('2024-05-07'))
  fireEvent.click(await screen.findByRole('button', { name: /2024年5月8日/ }))
  expect(change).toHaveBeenLastCalledWith(['2024-02-01', '2024-05-08'])
  fireEvent.keyDown(document, { key: 'Escape' })
  fireEvent.click(screen.getByRole('checkbox', { name: '至今' }))
  expect(change).toHaveBeenLastCalledWith(['2024-02-01', '至今'])
  rerender(view('至今'))
  expect(button('至今')).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox', { name: '至今' }))
  expect(change).toHaveBeenLastCalledWith(['2024-02-01', ''])
})
