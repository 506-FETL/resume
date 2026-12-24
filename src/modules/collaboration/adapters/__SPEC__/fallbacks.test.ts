import { afterEach, expect, it, vi } from 'vitest'
import { removeParticipant } from '../../domain/session'
import { removeRealtimeCursor } from '../cursor/state'
import { getParticipantColor } from '../../domain/participant-color'
import { createRealtimeUserId } from '../shared/realtime-user'
import { projectPointToViewport } from '../shared/viewport'
import { getStoredSessionRole, rememberSessionRole } from '../session/storage'
import { startCollaborationLeaseMonitor } from '../session/lease'

vi.mock('@/lib/transport/supabase/client', () => ({ default: {} }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('同一用户复用光标颜色，缺少视口或移除不存在的成员时保留原对象', () => {
  const ids = Array.from({ length: 32 }, (_, i) => 'member-' + i)
  const colors = ids.map(getParticipantColor)

  expect(ids.map(getParticipantColor)).toEqual(colors)
  expect(new Set(colors).size).toBeGreaterThan(6)

  for (const color of colors) expect(color).toMatch(/^#[a-f0-9]{6}$/)

  const point = { x: 100, y: 25 },
    empty = {}

  expect(
    projectPointToViewport(point, undefined, { width: 300, height: 300 }),
  ).toBe(point)

  expect(removeParticipant(empty, 'absent')).toBe(empty)
  expect(removeRealtimeCursor(empty, 1)).toBe(empty)
})

it('无窗口和会话存储时不启动租约轮询，临时编号仍可生成', () => {
  vi.useFakeTimers()
  vi.setSystemTime(123456)
  vi.stubGlobal('crypto', undefined)

  const id = createRealtimeUserId()

  expect(id).toBeGreaterThanOrEqual(123456)
  expect(id).toBeLessThan(124456)

  rememberSessionRole({
    sessionId: 's',
    resumeId: 'r',
    userId: 'u',
    role: 'host',
  })

  expect(getStoredSessionRole('s', 'r', 'u')).toBeNull()

  const renew = vi.fn()

  const stop = startCollaborationLeaseMonitor({
    renew,
    onRevoked: vi.fn(),
    onTransientError: vi.fn(),
  })

  vi.advanceTimersByTime(60000)
  stop()
  expect(renew).not.toHaveBeenCalled()
})
