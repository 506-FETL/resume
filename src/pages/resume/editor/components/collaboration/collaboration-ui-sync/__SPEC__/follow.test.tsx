// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { createChannel } from '@/modules/collaboration/adapters/__SPEC__/realtime-channel'
import {
  COLLAB_UI_STATE_EVENT,
  COLLAB_UI_ACTION_EVENT,
} from '@/modules/collaboration/adapters/ui-channel/constants'
import {
  createUIActionPayload,
  createUIStatePayload,
} from '@/modules/collaboration/adapters/ui-channel/channel'
import { CollaborationUISync } from '..'

const connect = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { channel: connect },
}))

vi.mock(
  import('@/modules/collaboration/adapters/connections'),
  async (original) => ({
    ...(await original()),
    createRealtimeUserId: () => 1,
  }),
)

vi.mock('sonner', () => ({ toast: { info: vi.fn() } }))

test('切换为独立浏览后仍能看见在线成员，但远端操作只在跟随模式下改变抽屉', async () => {
  const channel = createChannel()

  connect.mockReturnValue(channel)

  const setDrawerOpen = vi.fn()
  const peer = { userId: 2, userName: '同伴', color: '#fff' }

  const { unmount } = render(
    <CollaborationUISync
      roomName='review'
      identity={{ userId: 'owner', userName: '用户', color: '#123' }}
      activeTabId='basics'
      updateActiveTabId={vi.fn()}
      scrollContainerRef={{ current: null }}
      drawerOpen={false}
      setDrawerOpen={setDrawerOpen}
    />,
  )

  await act(async () => {
    await channel.status()
  })

  act(() =>
    channel.emit(COLLAB_UI_STATE_EVENT, {
      payload: createUIStatePayload({
        identity: peer,
        drawerOpen: false,
        activeTabId: 'basics',
      }),
    }),
  )

  expect(screen.getByLabelText('在线协作者 1 人')).toBeInTheDocument()

  const remoteOpen = () =>
    channel.emit(COLLAB_UI_ACTION_EVENT, {
      payload: createUIActionPayload(peer, {
        kind: 'drawer-toggle',
        open: true,
      }),
    })

  fireEvent.click(screen.getByRole('button', { name: '跟随中' }))
  act(remoteOpen)
  expect(setDrawerOpen).not.toHaveBeenCalled()
  expect(screen.getByLabelText('在线协作者 1 人')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '独立浏览' }))
  act(remoteOpen)
  expect(setDrawerOpen).toHaveBeenCalledWith(true)
  act(() => channel.emit('leave', { leftPresences: [{ userId: 2 }] }))
  expect(screen.queryByLabelText(/在线协作者/)).toBeNull()
  unmount()
  expect(channel.unsubscribe).toHaveBeenCalledOnce()
})
