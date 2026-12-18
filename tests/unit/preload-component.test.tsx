// @vitest-environment jsdom
import { act, fireEvent, render, renderHook } from '@testing-library/react'
import { createDeferredComponent } from '@/components/deferred-content'
import { usePreloadedComponent } from '@/hooks/use-preloaded-component'
import { expect, test, vi } from 'vitest'
import { preloadComponent } from '@/lib/preload-component'

test('入口预取和页面挂载复用同一请求，失败后可以重试', async () => {
  const Page = () => null

  const load = vi
    .fn(async () => ({ default: Page }))
    .mockRejectedValueOnce(new Error('分包不可用'))

  const page = preloadComponent(load)
  const first = page.load()
  const mounted = page.load()

  await Promise.allSettled([first, mounted])

  expect(load).toHaveBeenCalledTimes(1)
  expect(page.ready).toBeUndefined()
  await page.load()
  expect(page.ready).toBe(Page)
  expect(load).toHaveBeenCalledTimes(2)
})

test('分享阅读不下载管理外壳，离开时的迟到结果只供再次访问使用', async () => {
  const Shell = () => null
  let finish!: () => void

  const gate = new Promise<void>((resolve) => {
    finish = resolve
  })

  const load = vi.fn(async () => {
    await gate

    return { default: Shell }
  })

  const shell = preloadComponent(load)

  const view = renderHook((enabled) => usePreloadedComponent(shell, enabled), {
    initialProps: false,
  })

  expect(load).not.toHaveBeenCalled()
  view.rerender(true)
  expect(load).toHaveBeenCalledTimes(1)
  view.rerender(false)

  await act(async () => {
    finish()
    await shell.load()
  })

  expect(view.result.current).toBeUndefined()

  await act(async () => view.rerender(true))
  expect(view.result.current).toBe(Shell)
  expect(load).toHaveBeenCalledTimes(1)
})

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
