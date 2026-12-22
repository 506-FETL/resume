// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { MonthPicker } from '../month-picker'
import { Calendar } from '../calendar'

afterEach(() => {
  vi.useRealTimers()
})

const button = (name: string) => screen.getByRole('button', { name })

it('兼容完整日期并按月回传，翻年受上下界约束，外部重置同步面板', () => {
  const onChange = vi.fn()

  const { rerender } = render(
    <MonthPicker
      value='2024-02-29'
      onChange={onChange}
      minYear={2023}
      maxYear={2025}
    />,
  )

  expect(button('2024年2月')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(button('上一年'))
  expect(button('上一年')).toBeDisabled()
  fireEvent.click(button('下一年'))
  fireEvent.click(button('下一年'))
  expect(button('下一年')).toBeDisabled()
  fireEvent.click(button('2025年3月'))
  expect(onChange).toHaveBeenCalledExactlyOnceWith('2025-03')
  rerender(<MonthPicker value='2010-11' onChange={onChange} />)
  expect(button('2010年11月')).toHaveAttribute('aria-pressed', 'true')
})

it('年份翻页不会提交，未来年月不可选，允许选择当月', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 5, 3))

  const onChange = vi.fn()

  render(<MonthPicker disableFuture minYear={2010} onChange={onChange} />)
  fireEvent.click(button('选择年份'))
  fireEvent.click(button('上一页'))
  expect(button('2009年')).toBeDisabled()
  expect(button('上一页')).toBeDisabled()
  fireEvent.click(button('下一页'))
  expect(button('2027年')).toBeDisabled()
  fireEvent.click(button('2026年'))
  expect(button('2026年7月')).toBeDisabled()
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.click(button('2026年6月'))
  expect(onChange).toHaveBeenCalledWith('2026-06')
})

it('日历显示周数、年月下拉与选中状态，闰日可切换到相邻日期', () => {
  const selected = new Date(2024, 1, 29)
  const onSelect = vi.fn()

  render(
    <Calendar
      mode='single'
      showWeekNumber
      defaultMonth={selected}
      captionLayout='dropdown'
      selected={selected}
      onSelect={onSelect}
    />,
  )

  expect(screen.getAllByRole('combobox')).toHaveLength(2)

  expect(screen.getByRole('button', { name: /2024年2月29日/ })).toHaveAttribute(
    'data-selected-single',
    'true',
  )

  fireEvent.click(screen.getByRole('button', { name: /2024年2月28日/ }))
  expect(onSelect.mock.calls[0][0]).toEqual(new Date(2024, 1, 28))
})
