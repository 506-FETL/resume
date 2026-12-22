// @vitest-environment jsdom
import { test, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useReadingPosition } from '../use-reading-position'

function Article() {
  const { pageRef, restoring } = useReadingPosition()

  return <article ref={pageRef}>{restoring ? '继续阅读' : '最新一期'}</article>
}

function open(key: string) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/changelog', key }]}>
      <main data-route-viewport>
        <Article />
      </main>
    </MemoryRouter>,
  )
}

test('离场动画中的滚动不覆盖阅读位置，同路径新入口从顶部开始', () => {
  const first = open('one')
  const viewport = screen.getByRole('main')

  fireEvent.scroll(viewport, { target: { scrollTop: 380 } })
  viewport.inert = true
  fireEvent.scroll(viewport, { target: { scrollTop: 0 } })
  first.unmount()
  fireEvent.scroll(viewport, { target: { scrollTop: 120 } })

  const another = open('two')

  expect(screen.getByRole('main').scrollTop).toBe(0)
  expect(screen.getByRole('article')).toHaveTextContent('最新一期')
  another.unmount()
  open('one')
  expect(screen.getByRole('main').scrollTop).toBe(380)
  expect(screen.getByRole('article')).toHaveTextContent('继续阅读')
})
