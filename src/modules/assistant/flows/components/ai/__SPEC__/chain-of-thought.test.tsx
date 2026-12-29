// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import Demo, {
  ChainOfThought,
  ChainOfThoughtHeader,
  ChainOfThoughtContent,
  ChainOfThoughtStep,
} from '../chain-of-thought'

it('受控折叠面板先请求展开，外部更新后展示步骤和说明', () => {
  const change = vi.fn()

  const view = (open: boolean) => (
    <ChainOfThought open={open} onOpenChange={change}>
      <ChainOfThoughtHeader>步骤</ChainOfThoughtHeader>
      <ChainOfThoughtContent>
        <ChainOfThoughtStep
          label='校对'
          status='pending'
          description='等待资料'
        />
      </ChainOfThoughtContent>
    </ChainOfThought>
  )

  const { rerender } = render(view(false))

  fireEvent.click(screen.getByRole('button', { name: '步骤' }))
  expect(change).toHaveBeenCalledWith(true)
  expect(screen.queryByText('等待资料')).toBeNull()
  rerender(view(true))
  expect(screen.getByText('等待资料')).toBeInTheDocument()
})

it('默认展开时保留图片说明与来源，点击标题收起', () => {
  render(<Demo />)

  expect(
    screen.getByRole('img', { name: 'Chocolate chip cookies' }),
  ).toHaveAttribute('src', expect.stringMatching(/^data:image\/png/))

  const button = screen.getByRole('button', { name: 'Chain of Thought' })

  expect(button).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'false')
})
