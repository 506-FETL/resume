// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useFeatureGuidesStore as store } from '@/store/feature-guides'
import FeatureGuide from '..'

afterEach(() => {
  store.setState({ dismissed: {} })
})

it('提示不自动聚焦，确认后回到入口，只记录本账户与当前功能', async () => {
  const guide = (
    account: string | null,
    id: 'comments' | 'assistant-quote' = 'comments',
  ) => (
    <FeatureGuide account={account} id={id}>
      <button>入口</button>
    </FeatureGuide>
  )

  const { rerender } = render(guide(null))

  expect(screen.queryByRole('dialog')).toBeNull()

  const trigger = screen.getByRole('button', { name: '入口' })

  trigger.focus()
  rerender(guide('a'))

  expect(
    await screen.findByRole('dialog', { name: '划词评论' }),
  ).toHaveTextContent('选中')

  expect(trigger).toHaveFocus()

  const done = screen.getByRole('button', { name: '知道了' })

  done.focus()
  fireEvent.click(done)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(trigger).toHaveFocus()

  expect(
    JSON.parse(localStorage.getItem('gresume-feature-guides-v1')!).state
      .dismissed,
  ).toEqual({ a: ['comments'] })

  rerender(guide('b'))
  expect(await screen.findByRole('dialog', { name: '划词评论' })).toBeVisible()
  rerender(guide('a'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  rerender(guide('a', 'assistant-quote'))

  expect(
    await screen.findByRole('dialog', { name: '引用到对话' }),
  ).toBeVisible()
})

it('Escape 关闭提示，正常使用按钮不会再次触发演示', async () => {
  const open = vi.fn()

  render(
    <FeatureGuide account='a' id='assistant-quote'>
      <button onClick={open}>打开画布</button>
    </FeatureGuide>,
  )

  await screen.findByRole('dialog')
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: '打开画布' }))
  expect(open).toHaveBeenCalledOnce()
  expect(store.getState().dismissed.a).toEqual(['assistant-quote'])
})
