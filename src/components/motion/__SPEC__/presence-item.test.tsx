// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { expect, it, vi } from 'vitest'
import { PresenceListItem, PresencePage } from '../presence-item'

const present = vi.hoisted(() => vi.fn(() => true))

vi.mock('motion/react', async (original) => ({
  ...(await original<typeof import('motion/react')>()),
  useIsPresent: present,
}))

it('页面退出后焦点交给容器，隔离旧列表和挂到外部的菜单，重开恢复交互', () => {
  const click = vi.fn(),
    event = vi.fn()

  function View() {
    return (
      <div tabIndex={-1} data-testid='host'>
        <PresencePage data-testid='page'>
          <ul>
            <PresenceListItem onClickCapture={event}>
              <button>焦点</button>
              {createPortal(
                <button onClick={click}>提交</button>,
                document.body,
              )}
            </PresenceListItem>
          </ul>
        </PresencePage>
      </div>
    )
  }

  const { rerender } = render(<View />)
  const portal = screen.getByText('提交')

  fireEvent.click(portal)
  expect(event).toHaveBeenCalledOnce()
  screen.getByText('焦点').focus()
  present.mockReturnValue(false)
  rerender(<View />)
  expect(screen.getByTestId('host')).toHaveFocus()
  expect(screen.getByTestId('page')).toHaveAttribute('aria-hidden', 'true')
  expect(fireEvent.click(portal)).toBe(false)
  expect(fireEvent.keyDown(portal, { key: 'Enter' })).toBe(false)
  expect(fireEvent.pointerDown(portal)).toBe(false)
  expect(click).toHaveBeenCalledOnce()
  present.mockReturnValue(true)
  rerender(<View />)
  expect(screen.getByTestId('page')).not.toHaveAttribute('aria-hidden')
  fireEvent.click(portal)
  expect(click).toHaveBeenCalledTimes(2)
})
