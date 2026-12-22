// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogSidebar,
  ResponsiveDialogSidebarItem,
  ResponsiveDialogHeader,
  ResponsiveDialogMain,
  ResponsiveDialogTitle,
  ResponsiveDialogDescription,
  ResponsiveDialogSection,
} from '../responsive-dialog'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('侧栏点击滚动到目标，手动滚动更新当前选项，关闭释放观察器', () => {
  const observe = vi.fn()
  const disconnect = vi.fn()
  let update!: (items: { target: Element; isIntersecting: boolean }[]) => void

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: typeof update) {
        update = callback
      }
      observe = observe
      disconnect = disconnect
    },
  )

  const close = vi.fn()

  const { unmount } = render(
    <ResponsiveDialog
      open
      onOpenChange={close}
      variant='sidebar'
      errors={{ second: true }}
    >
      <ResponsiveDialogHeader>
        <ResponsiveDialogTitle>简历设置</ResponsiveDialogTitle>
        <ResponsiveDialogDescription>编辑内容</ResponsiveDialogDescription>
      </ResponsiveDialogHeader>
      <ResponsiveDialogContent>
        <ResponsiveDialogSidebar title='栏目' description='跳转'>
          <ResponsiveDialogSidebarItem id='first' label='基本信息' />
          <ResponsiveDialogSidebarItem id='second' label='求职意向' />
        </ResponsiveDialogSidebar>
        <ResponsiveDialogMain>
          <ResponsiveDialogSection id='first' title='基本信息'>
            姓名
          </ResponsiveDialogSection>
          <ResponsiveDialogSection id='second' title='求职意向'>
            目标岗位
          </ResponsiveDialogSection>
        </ResponsiveDialogMain>
      </ResponsiveDialogContent>
    </ResponsiveDialog>,
  )

  const first = document.getElementById('first')!
  const second = document.getElementById('second')!

  expect(observe).toHaveBeenCalledWith(first)
  expect(observe).toHaveBeenCalledWith(second)

  const scroll = vi.spyOn(second, 'scrollIntoView')
  const tab = screen.getByRole('tab', { name: '求职意向' })

  fireEvent.click(tab)

  expect(scroll).toHaveBeenCalledWith(
    expect.objectContaining({ block: 'start' }),
  )

  expect(tab).toHaveAttribute('aria-selected', 'true')

  act(() =>
    update([
      { target: second, isIntersecting: false },
      { target: first, isIntersecting: true },
    ]),
  )

  expect(screen.getByRole('tab', { name: '基本信息' })).toHaveAttribute(
    'aria-selected',
    'true',
  )

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(close).toHaveBeenCalledWith(false)
  unmount()
  expect(disconnect).toHaveBeenCalled()
})
