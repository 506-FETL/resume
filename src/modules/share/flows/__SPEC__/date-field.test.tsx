// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import DateField from '../components/quick-dialog/date-field'
// 日历交互与分包耗时独立，先让 Vitest 编译日期组件。
import '../components/quick-dialog/calendar-content'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('选择分享截止日后可清除并恢复长期有效', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )

  const initial = new Date(new Date().getFullYear() + 1, 2, 15)

  function Field() {
    const [value, setValue] = useState<Date | undefined>(initial)

    return <DateField value={value} onChange={setValue} />
  }

  render(<Field />)

  const trigger = screen.getByRole('button', { name: /分享有效期/ })

  fireEvent.click(trigger)

  const grid = await screen.findByRole('grid', {}, { timeout: 4000 })
  const day = within(grid).getByText('16')

  fireEvent.click(day)
  await waitFor(() => expect(trigger).toHaveAccessibleName(/16/))
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('grid')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: '清除有效期' }))
  expect(trigger).toHaveAccessibleName('分享有效期：长期有效')
  expect(screen.queryByRole('button', { name: '清除有效期' })).toBeNull()
})
