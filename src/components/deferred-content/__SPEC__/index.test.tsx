// @vitest-environment jsdom
import { act, fireEvent, render } from '@testing-library/react'
import { createDeferredComponent } from '..'
import { expect, test, vi } from 'vitest'

test.each([false, true])(
  '预取与打开共享分包，失败重试保留最新参数，直接交接 %s',
  async (revealOnLoad) => {
    const Content = ({ title }: { title: string }) => <button>{title}</button>
    let finish!: () => void

    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })

    const load = vi
      .fn(async () => {
        await gate

        return { default: Content }
      })
      .mockRejectedValueOnce(new Error('连接失败'))

    const Deferred = createDeferredComponent(load, '详情', <div>读取中</div>, {
      revealOnLoad,
    })

    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      const page = render(<Deferred title='旧标题' />)
      const retry = await page.findByRole('button', { name: '重试' })

      fireEvent.click(retry)

      const pending = Deferred.preload()

      page.rerender(<Deferred title='新标题' />)
      expect(page.getByText('读取中')).toBeVisible()

      await act(async () => {
        finish()
        await pending
      })

      expect(await page.findByRole('button', { name: '新标题' })).toBeVisible()
      expect(load).toHaveBeenCalledTimes(2)
      page.unmount()

      const reopened = render(<Deferred title='再次打开' />)

      expect(reopened.getByText('再次打开')).toBeVisible()
      expect(load).toHaveBeenCalledTimes(2)
    } finally {
      errors.mockRestore()
    }
  },
)
