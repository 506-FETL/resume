// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test } from 'vitest'
import { OptimizationGuide } from '../guide'

afterEach(() => document.body.replaceChildren())

test('改稿演示同步问答和草稿，返回第一步时转移焦点，最后一步可循环', async () => {
  document.body.innerHTML = renderToStaticMarkup(<OptimizationGuide />)
  await import('../demo')

  const [back, next] = document.querySelectorAll<HTMLButtonElement>(
    '.turnbuttons button',
  )

  expect(back).toBeDisabled()
  fireEvent.click(next)

  expect(
    document.querySelector('[data-draft]:not([hidden])'),
  ).toHaveTextContent('IndexedDB')

  expect(next).toHaveAccessibleName('下一步，看改稿')
  back.focus()
  fireEvent.click(back)
  expect(next).toHaveFocus()
  fireEvent.click(next)
  fireEvent.click(next)
  expect(next).toHaveAccessibleName('从头看')
  expect(screen.getByRole('link', { name: '看完整简历' })).toBeVisible()
  fireEvent.click(next)
  expect(back).toBeDisabled()
  expect(screen.getByText('1 / 3')).toBeVisible()
})
