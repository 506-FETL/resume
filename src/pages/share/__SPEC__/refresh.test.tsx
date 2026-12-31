// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Zoom from '../components/detail/zoom'

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

afterEach(cleanup)

test('访客预览放大时复制静态纸页，关闭后回焦且不移动原件', async () => {
  const node = document.createElement('div')

  Object.defineProperties(node, {
    offsetWidth: { value: 720 },
    offsetHeight: { value: 1080 },
  })

  node.textContent = '原版正文'
  render(<Zoom documentRef={{ current: node }} title='实习' />)

  const trigger = screen.getByRole('button', { name: '放大访客预览' })

  fireEvent.click(trigger)
  expect(screen.getByText('原版正文')).not.toBe(node)
  expect(node.isConnected).toBe(false)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  await waitFor(() => expect(trigger).toHaveFocus())
})
