// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { bindOpening } from '../handoff'
import { FinishOpening } from '../finish-opening'

vi.mock('@/modules/resume/flows/creation', () => ({}))

vi.mock(
  '@/modules/resume/flows/creation/components/creation-content',
  () => ({}),
)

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

  return { root, original, finish, transfer }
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

test.each(['pointer', 'space'])(
  '按压跨过接管边界，%s 抬起后的原生点击只交接一次',
  async (kind) => {
    const { root, original, transfer } = start()

    original.focus()

    if (kind === 'pointer')
      fireEvent.pointerDown(original, {
        button: 0,
        isPrimary: true,
        pointerId: 1,
      })
    else fireEvent.keyDown(original, { key: ' ' })

    const ready = vi.fn()
    const wait = transfer.waitForPress()

    expect(wait).toBeDefined()

    const done = wait!.then(ready)

    await Promise.resolve()
    expect(ready).not.toHaveBeenCalled()

    if (kind === 'pointer') fireEvent.pointerUp(original, { pointerId: 1 })
    else fireEvent.keyUp(original, { key: ' ' })

    fireEvent.click(original)
    await done

    const resume = transfer()

    root.innerHTML = '<button data-create-entry="new">新建</button>'

    const click = vi.fn()

    root.addEventListener('click', click)
    resume()
    expect(click).toHaveBeenCalledOnce()
  },
)

test.each(['pointercancel', 'blur', 'visibilitychange', 'Escape'])(
  '接管等待中的 %s 会立即放弃按压',
  async (event) => {
    const { original, transfer, finish } = start()

    fireEvent.pointerDown(original, {
      button: 0,
      isPrimary: true,
      pointerId: 1,
    })

    const pending = transfer.waitForPress()

    expect(pending).toBeDefined()

    if (event === 'Escape') fireEvent.keyDown(document, { key: 'Escape' })
    else (event === 'blur' ? window : document).dispatchEvent(new Event(event))

    await pending
    expect(transfer.waitForPress()).toBeUndefined()
    expect(finish().click).not.toHaveBeenCalled()
  },
)

test.each(['focus', 'scroll', 'pointerleave', 'popstate', 'Escape'])(
  '接管前 %s 取消按压，后续抬起不补点',
  (reason) => {
    const { root, original, transfer, finish } = start()

    original.focus()

    fireEvent.pointerDown(original, {
      button: 0,
      isPrimary: true,
      pointerId: 1,
    })

    if (reason === 'focus') root.querySelector('a')!.focus()
    else if (reason === 'Escape') fireEvent.keyDown(document, { key: 'Escape' })
    else if (reason === 'pointerleave')
      fireEvent.pointerLeave(document, { pointerId: 1 })
    else (reason === 'scroll' ? root : window).dispatchEvent(new Event(reason))

    expect(transfer.waitForPress()).toBeUndefined()
    fireEvent.pointerUp(original, { pointerId: 1 })
    fireEvent.click(original, { detail: 1 })
    expect(finish().click).not.toHaveBeenCalled()
  },
)

test('WebKit 鼠标按下让焦点暂时回到外层滚动区时仍等原生点击', () => {
  const { root, original, transfer, finish } = start()
  const viewport = root.querySelector<HTMLElement>('[data-opening-scroll]')!

  viewport.tabIndex = -1
  original.focus()
  fireEvent.pointerDown(original, { button: 0, isPrimary: true, pointerId: 1 })
  viewport.focus()
  expect(transfer.waitForPress()).toBeDefined()
  fireEvent.pointerUp(original, { pointerId: 1 })
  fireEvent.click(original)
  expect(finish().click).toHaveBeenCalledOnce()
})
