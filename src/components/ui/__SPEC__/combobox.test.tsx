// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import {
  Combobox,
  ComboboxValue,
  ComboboxInput,
  ComboboxList,
  ComboboxContent,
  ComboboxSeparator,
  ComboboxItem,
  ComboboxGroup,
  ComboboxLabel,
  ComboboxEmpty,
  ComboboxCollection,
  ComboboxChips,
  ComboboxChip,
  ComboboxChipsInput,
  useComboboxAnchor,
} from '../combobox'

it('展开选择时焦点留在输入框，选中后可以清除', async () => {
  const onChange = vi.fn()

  render(
    <Combobox onValueChange={onChange}>
      <ComboboxInput aria-label='工作城市' showClear />
      <ComboboxContent>
        <ComboboxList>
          <ComboboxGroup>
            <ComboboxLabel>华东</ComboboxLabel>
            <ComboboxItem value='上海'>上海</ComboboxItem>
          </ComboboxGroup>
          <ComboboxSeparator />
          <ComboboxItem value='北京'>北京</ComboboxItem>
        </ComboboxList>
      </ComboboxContent>
    </Combobox>,
  )

  const input = screen.getByRole('combobox')
  const trigger = screen.getByLabelText('切换选项')

  fireEvent.mouseDown(trigger, { button: 0 })
  expect(input).toHaveFocus()
  fireEvent.click(trigger)
  fireEvent.click(await screen.findByRole('option', { name: '上海' }))
  expect(onChange.mock.lastCall?.[0]).toBe('上海')
  expect(input).toHaveValue('上海')
  fireEvent.click(screen.getByLabelText('清除选择'))
  expect(input).toHaveValue('')
  expect(onChange.mock.lastCall?.[0]).toBeNull()
})

it('多选时可删除独立标签，键入后集合按文本筛选', async () => {
  const change = vi.fn()

  function Select() {
    const anchor = useComboboxAnchor()

    return (
      <Combobox
        multiple
        items={['北京', '南京', '上海']}
        defaultValue={['北京', '上海']}
        onValueChange={change}
      >
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(values: string[]) =>
              values.map((item) => (
                <ComboboxChip key={item}>{item}</ComboboxChip>
              ))
            }
          </ComboboxValue>
          <ComboboxChipsInput aria-label='城市' />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>无匹配城市</ComboboxEmpty>
          <ComboboxList>
            <ComboboxCollection>
              {(item: string) => (
                <ComboboxItem key={item} value={item}>
                  {item}
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    )
  }

  const { container } = render(<Select />)

  fireEvent.click(container.querySelector('[data-slot=combobox-chip-remove]')!)
  expect(change.mock.lastCall?.[0]).toEqual(['上海'])

  const input = screen.getByRole('combobox')

  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.change(input, { target: { value: '南' } })

  expect(
    await screen.findByRole('option', { name: '南京' }),
  ).toBeInTheDocument()

  expect(screen.queryByRole('option', { name: '北京' })).toBeNull()
  fireEvent.change(input, { target: { value: '厦门' } })
  expect(await screen.findByText('无匹配城市')).toBeInTheDocument()
})
