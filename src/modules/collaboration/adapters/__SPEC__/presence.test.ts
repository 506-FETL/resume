// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { CollaborationRoom } from '../../contracts/ui'
import { afterEach, expect, it, vi } from 'vitest'
import { useRealtimeCursors } from '../cursor/hook'
import {
  upsertRealtimeCursor,
  upsertRealtimeCursorBatch,
} from '../cursor/state'
import { mergeRemoteUIState, removeRemoteUIUser } from '../../domain/ui-state'
import { getParticipantColor } from '../../domain/participant-color'
import { openCollaborationChannel } from '../realtime-channel'

afterEach(() => {
  vi.useRealTimers()
})

it('按帧合并指针位置，重发最新位置给新成员，离开时清除待绘制的光标', async () => {
  vi.useFakeTimers()

  const send = vi.fn()
  const room: CollaborationRoom = { id: 1, send }

  const { result, unmount } = renderHook(() =>
    useRealtimeCursors({
      room,
      username: '小满',
      color: '#abc',
      throttleMs: 30,
    }),
  )

  const self = room.id
  const peer = self + 1

  const move = (x: number) =>
    window.dispatchEvent(
      new MouseEvent('pointermove', { clientX: x, clientY: 7 }),
    )

  room.cursor?.join()
  move(20)
  move(32)
  vi.advanceTimersByTime(16)
  expect(send).not.toHaveBeenCalled()
  vi.advanceTimersByTime(16)
  expect(send).toHaveBeenCalledTimes(1)

  const sent = send.mock.calls[0][0]

  expect(sent.payload).toMatchObject({
    user: { id: self },
    position: { x: 32, y: 7 },
  })

  room.cursor?.join()
  expect(send).toHaveBeenLastCalledWith(sent)
  expect(send).toHaveBeenCalledTimes(2)

  const remote = (id: number, x: number) =>
    room.cursor?.move({
      ...sent.payload,
      user: { id },
      position: { x, y: 20 },
      viewport: {
        width: window.innerWidth * 2,
        height: window.innerHeight * 2,
      },
    })

  const leave = () => room.cursor?.leave(peer)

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
  remote(peer, 60)
  move(42)
  unmount()
  vi.advanceTimersByTime(64)
  expect(room.cursor).toBeUndefined()
  expect(send).toHaveBeenCalledTimes(2)

  const cursors = upsertRealtimeCursor({}, sent.payload)

  expect(upsertRealtimeCursorBatch(cursors, [])).toBe(cursors)
  expect(cursors[self]).toEqual(sent.payload)
})

it('同一个房间发送和移除远端用户界面状态，关闭面板只解绑 UI', () => {
  const send = vi.fn()
  const room: CollaborationRoom = { id: 1, send }

  const broadcastState = vi.fn(),
    onRemoteState = vi.fn(),
    onRemoteAction = vi.fn(),
    onRemoteUserLeave = vi.fn()

  const identity = { userId: 1, userName: '阿岚', color: '#abc' }

  const connection = openCollaborationChannel({
    room,
    identity,
    broadcastState,
    onRemoteState,
    onRemoteAction,
    onRemoteUserLeave,
  })

  const state = { drawerOpen: true, activeTabId: null }
  const action = { kind: 'drawer-toggle', open: true } as const

  connection.sendState(state)
  connection.sendAction(action)

  expect(send.mock.calls.map(([message]) => message.payload)).toMatchObject([
    { ...identity, type: 'ui-state-update', state },
    { ...identity, type: 'ui-action', action },
  ])

  room.ui?.state({ ...send.mock.calls[0][0].payload, userId: 2 })

  const states = mergeRemoteUIState({}, onRemoteState.mock.calls[0][0])

  expect(states[2]).toEqual({ ...identity, userId: 2, ...state })
  expect(removeRemoteUIUser(states, 1)).toBe(states)
  expect(removeRemoteUIUser(states, 2)).toEqual({})
  room.ui?.join()
  expect(broadcastState).toHaveBeenCalledOnce()
  connection.close()
  expect(room.ui).toBeUndefined()
})

it('同一账户重连使用稳定的六位颜色，不同账户可以区分', () => {
  const ids = Array.from({ length: 64 }, (_, i) => 'user' + i)
  const colors = ids.map(getParticipantColor)

  expect(new Set(colors).size).toBeGreaterThan(30)
  expect(colors.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true)
  expect(ids.reverse().map(getParticipantColor)).toEqual(colors.reverse())
})
