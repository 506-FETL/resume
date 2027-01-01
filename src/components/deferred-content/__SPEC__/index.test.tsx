// @vitest-environment jsdom
import { act, render, waitFor } from '@testing-library/react'
import { createDeferredComponent } from '..'
import { expect, test, vi } from 'vitest'

test('预取与打开共享分包，加载后更新参数不丢失焦点', async () => {
  const Content = ({ title }: { title: string }) => <button>{title}</button>
  let finish!: () => void

  const gate = new Promise<void>((resolve) => {
    finish = resolve
  })

  const load = vi.fn(async () => {
    await gate

    return { default: Content }
  })

  const Deferred = createDeferredComponent(load, '详情', <div>读取中</div>)

  const pending = Deferred.preload()
  const page = render(<Deferred title='旧标题' />)

  page.rerender(<Deferred title='新标题' />)
  expect(page.getByText('读取中')).toBeVisible()

  await act(async () => {
    finish()
    await pending
  })

  const button = await page.findByRole('button', { name: '新标题' })

  button.focus()
  page.rerender(<Deferred title='刷新后' />)
  expect(page.getByRole('button', { name: '刷新后' })).toHaveFocus()
  page.unmount()

  const reopened = render(<Deferred title='再次打开' />)

  expect(reopened.getByText('再次打开')).toBeVisible()
  expect(load).toHaveBeenCalledOnce()
  reopened.unmount()
})

test('分包加载失败提示刷新页面，避免重复请求失效的脚本', async () => {
  const load = vi.fn().mockRejectedValue(Error('连接失败'))
  const Deferred = createDeferredComponent(load, '详情')
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})

  try {
    const page = render(<Deferred />)

    await waitFor(() =>
      expect(page.getByRole('button', { name: '刷新页面' })).toBeVisible(),
    )

    expect(page.getByRole('alert')).toHaveTextContent('暂时无法加载详情')
    expect(load).toHaveBeenCalledOnce()
    page.unmount()
  } finally {
    errors.mockRestore()
  }
})
