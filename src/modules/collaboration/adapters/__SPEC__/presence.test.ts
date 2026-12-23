// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { afterEach, expect, it, vi } from 'vitest'
import { useRealtimeCursors } from '../cursor/hook'
import {
  upsertRealtimeCursor,
  upsertRealtimeCursorBatch,
} from '../cursor/state'
import {
  bindCollaborationUIChannel,
  buildCollaborationUIChannelName,
  createUIActionPayload,
  createUIStatePayload,
  isUIChannelSubscribed,
  trackCollaborationUIChannelPresence,
} from '../ui-channel/channel'
import { mergeRemoteUIState, removeRemoteUIUser } from '../../domain/ui-state'
import { getParticipantColor } from '../../domain/participant-color'
import { createChannel } from './realtime-channel'
import { openCollaborationChannel } from '../realtime-channel'

const { channel } = vi.hoisted(() => ({ channel: vi.fn() }))

vi.mock('@/lib/transport/supabase/client', () => ({ default: { channel } }))

afterEach(() => {
  vi.useRealTimers()
})

it('按帧合并指针位置，重发最新位置给新成员，离开时清除待绘制的光标', async () => {
  vi.useFakeTimers()

  const room = createChannel()

  channel.mockReturnValue(room)

  const { result, unmount } = renderHook(() =>
    useRealtimeCursors({
      roomName: 'session',
      username: '小满',
      color: '#abc',
      throttleMs: 30,
    }),
  )

  await act(async () => room.status())

  const self = room.track.mock.calls[0][0].userId
  const peer = self + 1

  const move = (x: number) =>
    window.dispatchEvent(
      new MouseEvent('pointermove', { clientX: x, clientY: 7 }),
    )

  room.emit('join')
  move(20)
  move(32)
  vi.advanceTimersByTime(16)
  expect(room.send).not.toHaveBeenCalled()
  vi.advanceTimersByTime(16)
  expect(room.send).toHaveBeenCalledTimes(1)

  const sent = room.send.mock.calls[0][0]

  expect(sent.payload).toMatchObject({
    user: { id: self },
    position: { x: 32, y: 7 },
  })

  room.emit('join')
  expect(room.send).toHaveBeenLastCalledWith(sent)
  expect(room.send).toHaveBeenCalledTimes(2)

  const remote = (id: number, x: number) =>
    room.emit(sent.event, {
      payload: {
        ...sent.payload,
        user: { id },
        position: { x, y: 20 },
        viewport: {
          width: window.innerWidth * 2,
          height: window.innerHeight * 2,
        },
      },
    })

  const leave = () =>
    room.emit('leave', {
      leftPresences: [
        { userId: self },
        { userId: '?' },
        { metadata: { userId: String(peer) } },
      ],
    })

  remote(self, 10)
  remote(peer, 10)
  remote(peer, 40)
  act(() => vi.advanceTimersByTime(16))
  expect(Object.keys(result.current.cursors)).toEqual([String(peer)])
  expect(result.current.cursors[peer].position).toEqual({ x: 20, y: 10 })
  remote(peer, 50)

  act(() => {
    leave()
    vi.advanceTimersByTime(16)
  })

  expect(result.current.cursors).toEqual({})
  act(() => room.status('CLOSED'))
  remote(peer, 60)
  move(42)
  unmount()
  vi.advanceTimersByTime(64)
  expect(room.unsubscribe).toHaveBeenCalledOnce()
  expect(room.send).toHaveBeenCalledTimes(2)

  const cursors = upsertRealtimeCursor({}, sent.payload)

  expect(upsertRealtimeCursorBatch(cursors, [])).toBe(cursors)
  expect(cursors[self]).toEqual(sent.payload)
})

it('抽屉广播仅处理远端用户，忽略无效成员和自己的动作', async () => {
  const room = createChannel()
  const channel = room as unknown as RealtimeChannel

  const onRemoteUserJoin = vi.fn(),
    onRemoteUserLeave = vi.fn(),
    onRemoteState = vi.fn(),
    onRemoteAction = vi.fn()

  const identity = { userId: 2, userName: '阿岚', color: '#abc' }

  expect(buildCollaborationUIChannelName('cv')).toBe('cv:ui')
  expect(isUIChannelSubscribed('SUBSCRIBED')).toBe(true)

  bindCollaborationUIChannel({
    channel,
    selfUserId: 1,
    onRemoteUserJoin,
    onRemoteUserLeave,
    onRemoteState,
    onRemoteAction,
  })

  await trackCollaborationUIChannelPresence(channel, identity)

  expect(room.track).toHaveBeenCalledWith(
    expect.objectContaining({ metadata: identity }),
  )

  for (const userId of [1, 2]) {
    const members = [{}, { userId: 'bad' }, { userId: 1, metadata: { userId } }]

    room.emit('join', { newPresences: members })
    room.emit('leave', { leftPresences: members })

    const user = { ...identity, userId }

    room.emit('collab-ui-state', {
      payload: createUIStatePayload({
        identity: user,
        drawerOpen: true,
        activeTabId: null,
      }),
    })

    room.emit('collab-ui-action', {
      payload: createUIActionPayload(user, {
        kind: 'drawer-toggle',
        open: true,
      }),
    })
  }

  expect(onRemoteUserJoin).toHaveBeenCalledOnce()
  expect(onRemoteUserLeave.mock.calls).toEqual([[2]])

  expect(onRemoteAction).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      userId: 2,
      action: { kind: 'drawer-toggle', open: true },
    }),
  )

  expect(onRemoteState).toHaveBeenCalledOnce()

  const states = mergeRemoteUIState({}, onRemoteState.mock.calls[0][0])

  expect(states[2]).toEqual({
    ...identity,
    drawerOpen: true,
    activeTabId: null,
  })

  expect(removeRemoteUIUser(states, 1)).toBe(states)
  expect(removeRemoteUIUser(states, 2)).toEqual({})
})

it('同一账户重连使用稳定的六位颜色，不同账户可以区分', () => {
  const ids = Array.from({ length: 64 }, (_, i) => 'user' + i)
  const colors = ids.map(getParticipantColor)

  expect(new Set(colors).size).toBeGreaterThan(30)
  expect(colors.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true)
  expect(ids.reverse().map(getParticipantColor)).toEqual(colors.reverse())
})

it('只向已连接的房间发送界面状态，重连时补发，主动退出后不恢复', async () => {
  const room = createChannel()
  const broadcastState = vi.fn()
  const onDisconnect = vi.fn()

  channel.mockReturnValueOnce(room)

  const identity = { userId: 1, userName: '小满', color: '#abc' }
  const state = { drawerOpen: true, activeTabId: null }
  const action = { kind: 'drawer-toggle', open: true } as const

  const connection = openCollaborationChannel({
    roomName: 'room',
    identity,
    broadcastState,
    onDisconnect,
    onRemoteAction: vi.fn(),
    onRemoteState: vi.fn(),
    onRemoteUserLeave: vi.fn(),
  })

  expect(channel).toHaveBeenCalledWith('room:ui')
  connection.sendState(state)
  connection.sendAction(action)
  expect(room.send).not.toHaveBeenCalled()
  await room.status()
  expect(broadcastState).toHaveBeenCalledOnce()

  connection.sendState(state)
  connection.sendAction(action)

  expect(
    room.send.mock.calls.map(([message]) => message.payload),
  ).toMatchObject([
    { ...identity, type: 'ui-state-update', state },
    { ...identity, type: 'ui-action', action },
  ])

  await room.status('CHANNEL_ERROR')
  expect(onDisconnect).toHaveBeenCalledOnce()
  connection.sendState(state)
  expect(room.send).toHaveBeenCalledTimes(2)
  await room.status()
  expect(broadcastState).toHaveBeenCalledTimes(2)
  connection.close()
  await room.status()
  expect(room.track).toHaveBeenCalledTimes(2)
  expect(room.unsubscribe).toHaveBeenCalledOnce()
})
