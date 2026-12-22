// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { bindOpening } from '../handoff'
import { FinishOpening } from '../finish-opening'

vi.mock('@/features/resume-creation', () => ({}))
vi.mock('@/features/resume-creation/components/creation-content', () => ({}))

afterEach(() => {
  document.body.replaceChildren()
})

function start() {
  const root = document.createElement('main')

  root.innerHTML =
    '<div data-opening-scroll><button data-create-entry="new"><span>新建</span></button><button data-create-entry="upload">上传</button><a href="/library">列表</a><div class="resume-library-scroll"></div></div>'

  document.body.append(root)

  const transfer = bindOpening(root)
  const original = root.querySelector('button')!

  root.querySelector('[data-opening-scroll]')!.scrollTop = 40
  root.querySelector('.resume-library-scroll')!.scrollTop = 90

  function finish() {
    const resume = transfer()

    root.innerHTML = root.innerHTML.replace(
      'data-opening-scroll',
      'data-route-viewport',
    )

    const list = vi.fn()
    const scroll = vi.fn()
    const click = vi.fn()

    root.querySelector('.resume-library-scroll')!.scrollTo = list
    root.querySelector('[data-route-viewport]')!.scrollTo = scroll
    root.addEventListener('click', click)
    render(<FinishOpening resume={resume} />)

    return { click, list, scroll }
  }

  return { root, original, finish }
}

test('页面接管后恢复滚动和创建入口焦点，首屏连点只交接一次', () => {
  const { root, original, finish } = start()

  fireEvent.click(original.firstChild!)
  fireEvent.click(original)
  expect(original).toHaveAttribute('aria-busy', 'true')

  const { click, list, scroll } = finish()

  expect(root.querySelector('button')).toHaveFocus()
  expect(click).toHaveBeenCalledOnce()
  expect(scroll).toHaveBeenCalledWith(0, 40)
  expect(list).toHaveBeenCalledWith(0, 90)
})

test.each(['Escape', 'link'])(
  '在接管前通过 %s 取消时保留当前焦点且不打开弹窗',
  (reason) => {
    const { root, original, finish } = start()

    fireEvent.click(original)

    if (reason === 'Escape') fireEvent.keyDown(document, { key: 'Escape' })
    else root.querySelector('a')!.focus()

    expect(original).not.toHaveAttribute('aria-busy')
    expect(finish().click).not.toHaveBeenCalled()

    expect(
      root.querySelector(reason === 'Escape' ? 'button' : 'a'),
    ).toHaveFocus()
  },
)
