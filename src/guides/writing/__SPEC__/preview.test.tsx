// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test } from 'vitest'
import { WritingDirectory } from '../directory'

afterEach(() => document.body.replaceChildren())

test('写作目录随键盘和鼠标更新预览，触摸经过保留当前文章', async () => {
  document.body.innerHTML = renderToStaticMarkup(<WritingDirectory />)
  await import('../preview')

  const [first, second, third] =
    document.querySelectorAll<HTMLAnchorElement>('.toc a')

  const more = screen.getByRole('link', { name: '阅读全文' })

  second.focus()
  expect(first).not.toHaveAttribute('aria-current')
  expect(second).toHaveAttribute('aria-current', 'true')

  expect(document.querySelector('.leaf p')).toHaveTextContent(
    second.dataset.intro!,
  )

  fireEvent.pointerEnter(third, { pointerType: 'touch' })
  expect(more).toHaveAttribute('href', second.getAttribute('href'))
  fireEvent.pointerEnter(third, { pointerType: 'mouse' })
  expect(more).toHaveAttribute('href', third.getAttribute('href'))
})
