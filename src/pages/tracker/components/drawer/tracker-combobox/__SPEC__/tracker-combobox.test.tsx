// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { TrackerCombobox } from '..'

it('城市选择后回焦原字段，清除只提交一次', async () => {
  const onChange = vi.fn()

  function CityField() {
    const [value, setValue] = useState('')

    return (
      <TrackerCombobox
        id='location'
        placeholder='城市'
        options={['上海', '北京', '南京']}
        value={value}
        onChange={(v) => {
          setValue(v)
          onChange(v)
        }}
      />
    )
  }

  render(<CityField />)

  const input = screen.getByRole('combobox')
  const trigger = screen.getByLabelText('切换选项')

  fireEvent.mouseDown(trigger, { button: 0 })
  expect(input).toHaveFocus()
  fireEvent.click(trigger)
  fireEvent.click(await screen.findByRole('option', { name: '上海' }))
  expect(input).toHaveFocus()
  expect(input).toHaveValue('上海')
  fireEvent.click(screen.getByLabelText('清除选择'))
  expect(input).toHaveValue('')
  expect(onChange.mock.calls).toEqual([['上海'], ['']])
})

it('输入职位只保留匹配项，允许使用新职位', async () => {
  const { rerender } = render(
    <TrackerCombobox
      id='position'
      value='设计'
      placeholder='职位'
      options={['设计师', '产品经理']}
      onChange={vi.fn()}
    />,
  )

  const input = screen.getByRole('combobox')

  fireEvent.click(input)
  expect(await screen.findByRole('option', { name: '设计师' })).toBeVisible()
  expect(screen.queryByRole('option', { name: '产品经理' })).toBeNull()

  rerender(
    <TrackerCombobox
      id='position'
      value='会计'
      placeholder='职位'
      options={['设计师', '产品经理']}
      onChange={vi.fn()}
    />,
  )

  expect(
    await screen.findByText('没有匹配项，可直接使用当前输入'),
  ).toBeVisible()

  expect(input).toHaveValue('会计')
})
