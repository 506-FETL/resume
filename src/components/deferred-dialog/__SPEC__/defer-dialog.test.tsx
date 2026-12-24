// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { deferDialog } from '..'
import { OpeningFeedback } from '../opening-feedback'

afterEach(() => {
  vi.useRealTimers()
})

it('加载失败后就地重试，成功预加载复用同一个入口', async () => {
  function Content() {
    return <div>已打开</div>
  }

  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('分包失败'))
    .mockResolvedValueOnce({ Content })

  const Panel = deferDialog(load, '创建', 'Content')

  render(
    <Panel open onClose={vi.fn()}>
      {(View) => <View />}
    </Panel>,
  )

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '暂时无法打开「创建」',
  )

  fireEvent.click(screen.getByRole('button', { name: '重试' }))
  expect(await screen.findByText('已打开')).toBeInTheDocument()
  Panel.preload()
  expect(load).toHaveBeenCalledTimes(2)
})

it('预载未完成时取消不会被迟到结果重新打开，再次打开可立即显示', async () => {
  let resolve!: (value: { default: typeof Content }) => void

  function Content() {
    return <div>素材列表</div>
  }

  const load = vi.fn(
    () =>
      new Promise<{ default: typeof Content }>((done) => {
        resolve = done
      }),
  )

  const Panel = deferDialog(load, '素材')

  const view = (open: boolean) => (
    <Panel open={open} onClose={vi.fn()}>
      {(View) => <View />}
    </Panel>
  )

  Panel.preload()

  const { rerender } = render(view(true))

  rerender(view(false))
  await act(async () => resolve({ default: Content }))
  expect(screen.queryByText('素材列表')).toBeNull()
  rerender(view(true))
  expect(screen.getByText('素材列表')).toBeInTheDocument()
  expect(load).toHaveBeenCalledOnce()
})

it('父弹窗内显示延迟反馈，点击取消或 Escape 回焦，其他入口操作取消等待', () => {
  vi.useFakeTimers()

  render(
    <div role='dialog'>
      <button>入口</button>
      <button>外部</button>
    </div>,
  )

  const parent = screen.getByRole('dialog')
  const opener = screen.getByText('入口')
  const close = vi.fn()

  render(<OpeningFeedback title='简历' opener={opener} onClose={close} />)
  expect(screen.queryByRole('button', { name: '取消' })).toBeNull()
  act(() => vi.advanceTimersByTime(500))

  const cancel = within(parent).getByRole('button', { name: '取消' })

  fireEvent.pointerDown(opener)
  fireEvent.pointerDown(cancel)
  fireEvent.keyDown(opener, { key: 'Tab' })
  expect(close).not.toHaveBeenCalled()
  cancel.focus()
  fireEvent.click(cancel)
  expect(opener).toHaveFocus()
  cancel.focus()
  fireEvent.keyDown(cancel, { key: 'Escape' })
  expect(opener).toHaveFocus()
  fireEvent.keyDown(screen.getByText('外部'), { key: 'Enter' })
  expect(close).toHaveBeenCalledTimes(3)
})
