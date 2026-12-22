// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { TemplateDetail } from '../detail'
import { featured } from '../../catalog/featured'

afterEach(() => document.body.replaceChildren())

test('模板放大时可切换缩放，点击内容不关闭，重新打开恢复适应宽度', async () => {
  document.body.innerHTML = renderToStaticMarkup(
    <TemplateDetail item={featured[0]} />,
  )

  const viewer = document.querySelector('dialog')!
  const paper = viewer.querySelector<HTMLElement>('.viewer-scroll')!

  paper.scrollTo = vi.fn()
  viewer.showModal = () => {
    viewer.open = true
  }
  viewer.close = () => {
    viewer.open = false
  }

  await import('../viewer')
  fireEvent.click(screen.getByRole('button', { name: '查看大图' }))

  const close = screen.getByRole('button', { name: '关闭大图' })

  expect(close).toHaveFocus()

  const scale = screen.getByRole('button', { name: '放大' })

  fireEvent.click(scale)
  expect(paper).toHaveClass('expanded')
  expect(scale).toHaveAccessibleName('适应宽度')
  expect(paper.scrollTo).toHaveBeenCalledWith(0, 0)
  fireEvent.click(paper.querySelector('img')!)
  expect(viewer.open).toBe(true)
  fireEvent.click(paper)
  expect(viewer.open).toBe(false)

  fireEvent.click(
    screen.getByRole('button', { name: '放大' + featured[0].label }),
  )

  expect(paper).not.toHaveClass('expanded')
  fireEvent.click(close)
  expect(viewer.open).toBe(false)
})
