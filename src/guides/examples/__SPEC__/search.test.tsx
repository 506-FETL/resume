// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { ExampleList } from '../directory'

afterEach(() => document.body.replaceChildren())

test('岗位搜索支持多个词、输入法和键盘导航，空结果隐藏摘录，清空后恢复', async () => {
  document.body.innerHTML = renderToStaticMarkup(<ExampleList />)

  const listeners = vi.spyOn(window, 'addEventListener')

  await import('../search')

  for (const [event, callback] of listeners.mock.calls) {
    if (event === 'pageshow') window.removeEventListener(event, callback)
  }

  const search = screen.getByRole('searchbox')
  const results = document.getElementById('results')!
  const preview = screen.getByRole('complementary', { name: '项目摘录' })
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-slug]'))
  const first = rows[0].querySelector('a')!
  const next = rows[1].querySelector('a')!

  const press = (key: string) =>
    fireEvent.keyDown(document.activeElement!, { key })

  search.focus()
  fireEvent.keyDown(search, { key: 'ArrowDown', isComposing: true })
  expect(search).toHaveFocus()
  press('ArrowDown')
  expect(first).toHaveFocus()
  press('ArrowDown')
  expect(next).toHaveFocus()
  press('ArrowUp')
  press('ArrowUp')
  expect(search).toHaveFocus()
  fireEvent.pointerEnter(rows[1], { pointerType: 'touch' })
  expect(rows[0]).toHaveAttribute('data-active')
  fireEvent.pointerEnter(rows[1], { pointerType: 'mouse' })
  expect(rows[1]).toHaveAttribute('data-active')
  fireEvent.click(screen.getByRole('link', { name: '产品与设计' }))

  expect(screen.getByRole('link', { name: '产品与设计' })).toHaveAttribute(
    'aria-current',
    'location',
  )

  fireEvent.input(search, { target: { value: '  退款   figma ' } })
  expect(results).toHaveTextContent('找到 1 份范例')

  expect(preview.querySelector('[data-peek]:not([hidden])')).toHaveTextContent(
    '退款申请页改版',
  )

  expect(first).not.toBeVisible()
  search.focus()
  press('ArrowDown')
  expect(document.activeElement).toHaveAccessibleName('产品设计师简历范例')
  press('Escape')
  expect(search).toHaveFocus()
  fireEvent.input(search, { target: { value: '没有匹配的岗位' } })
  expect(results).toHaveTextContent('没有找到相关范例')
  expect(preview).not.toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '清空搜索' }))
  expect(search).toHaveFocus()
  expect(first).toBeVisible()
  expect(results).toBeEmptyDOMElement()
})
