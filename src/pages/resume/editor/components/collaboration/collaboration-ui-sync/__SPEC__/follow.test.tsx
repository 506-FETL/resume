// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import type { CollaborationRoom } from '@/modules/collaboration/contracts/ui'
import {
  createUIActionPayload,
  createUIStatePayload,
} from '@/modules/collaboration/adapters/ui-channel/channel'
import { CollaborationUISync } from '..'

vi.mock('sonner', () => ({ toast: { info: vi.fn() } }))

test('切换为独立浏览后仍能看见在线成员，但远端操作只在跟随模式下改变抽屉', async () => {
  const send = vi.fn()
  const channel: CollaborationRoom = { id: 1, send }

  const setDrawerOpen = vi.fn()
  const peer = { userId: 2, userName: '同伴', color: '#fff' }

  const { unmount } = render(
    <CollaborationUISync
      room={channel}
      identity={{ userId: 'owner', userName: '用户', color: '#123' }}
      activeTabId='basics'
      updateActiveTabId={vi.fn()}
      scrollContainerRef={{ current: null }}
      drawerOpen={false}
      setDrawerOpen={setDrawerOpen}
    />,
  )

  act(() =>
    channel.ui?.state(
      createUIStatePayload({
        identity: peer,
        drawerOpen: false,
        activeTabId: 'basics',
      }),
    ),
  )

  expect(screen.getByLabelText('在线协作者 1 人')).toBeInTheDocument()

  const remoteOpen = () =>
    channel.ui?.action(
      createUIActionPayload(peer, {
        kind: 'drawer-toggle',
        open: true,
      }),
    )

  fireEvent.click(screen.getByRole('button', { name: '跟随中' }))
  act(remoteOpen)
  expect(setDrawerOpen).not.toHaveBeenCalled()
  expect(screen.getByLabelText('在线协作者 1 人')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '独立浏览' }))
  act(remoteOpen)
  expect(setDrawerOpen).toHaveBeenCalledWith(true)
  act(() => channel.ui?.leave(2))
  expect(screen.queryByLabelText(/在线协作者/)).toBeNull()
  unmount()
  expect(channel.ui).toBeUndefined()
})
