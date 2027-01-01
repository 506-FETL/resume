import type {
  CursorEventPayload,
  UseRealtimeCursorsOptions,
  UseRealtimeCursorsReturn,
} from './types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getViewportSize, projectPointToViewport } from '../shared/viewport'
import { createCursorPayload } from './channel'
import { COLLAB_CURSOR_EVENT } from './constants'
import {
  projectRealtimeCursor,
  removeRealtimeCursor,
  upsertRealtimeCursorBatch,
} from './state'

export function useRealtimeCursors({
  room,
  username,
  color,
  throttleMs,
}: UseRealtimeCursorsOptions): UseRealtimeCursorsReturn {
  const userId = room.id

  const [cursors, setCursors] = useState<UseRealtimeCursorsReturn['cursors']>(
    {},
  )

  const cursorPayloadRef = useRef<CursorEventPayload | null>(null)

  const latestPointerPositionRef = useRef<
    CursorEventPayload['position'] | null
  >(null)

  const sendFrameRef = useRef<number | null>(null)
  const lastSentAtRef = useRef(0)
  const pendingRemoteCursorsRef = useRef<Record<number, CursorEventPayload>>({})
  const flushRemoteFrameRef = useRef<number | null>(null)
  const flushOutgoingCursorRef = useRef<(frameTime: number) => void>(() => {})

  const flushRemoteCursors = useCallback(() => {
    flushRemoteFrameRef.current = null

    const batch = Object.values(pendingRemoteCursorsRef.current)

    pendingRemoteCursorsRef.current = {}

    if (batch.length === 0) {
      return
    }

    setCursors((prev) => upsertRealtimeCursorBatch(prev, batch))
  }, [])

  const scheduleRemoteCursorFlush = useCallback(() => {
    if (flushRemoteFrameRef.current !== null) {
      return
    }

    flushRemoteFrameRef.current = requestAnimationFrame(flushRemoteCursors)
  }, [flushRemoteCursors])

  const flushOutgoingCursor = useCallback(
    (frameTime: number) => {
      sendFrameRef.current = null

      const latestPosition = latestPointerPositionRef.current

      if (!latestPosition) {
        return
      }

      if (frameTime - lastSentAtRef.current < throttleMs) {
        sendFrameRef.current = requestAnimationFrame((nextFrameTime) => {
          flushOutgoingCursorRef.current(nextFrameTime)
        })

        return
      }

      const payload = createCursorPayload({
        position: latestPosition,
        viewport: getViewportSize(),
        userId,
        username,
        color,
      })

      cursorPayloadRef.current = payload
      latestPointerPositionRef.current = null
      lastSentAtRef.current = frameTime
      room.send({ event: COLLAB_CURSOR_EVENT, payload })
    },
    [throttleMs, userId, username, color, room],
  )

  useEffect(() => {
    flushOutgoingCursorRef.current = flushOutgoingCursor
  }, [flushOutgoingCursor])

  const scheduleOutgoingCursorFlush = useCallback(() => {
    if (sendFrameRef.current !== null) {
      return
    }

    sendFrameRef.current = requestAnimationFrame((frameTime) => {
      flushOutgoingCursorRef.current(frameTime)
    })
  }, [])

  const handlePointerMove = useCallback(
    (event: PointerEvent) => {
      latestPointerPositionRef.current = {
        x: event.clientX,
        y: event.clientY,
      }

      scheduleOutgoingCursorFlush()
    },
    [scheduleOutgoingCursorFlush],
  )

  useEffect(() => {
    room.cursor = {
      leave: (leftUserId) => {
        delete pendingRemoteCursorsRef.current[leftUserId]
        setCursors((prev) => removeRealtimeCursor(prev, leftUserId))
      },
      move: (payload) => {
        pendingRemoteCursorsRef.current[payload.user.id] =
          projectRealtimeCursor(payload, (point, viewport) =>
            projectPointToViewport(point, viewport),
          )

        scheduleRemoteCursorFlush()
      },
      join: () => {
        if (!cursorPayloadRef.current) {
          return
        }

        room.send({
          event: COLLAB_CURSOR_EVENT,
          payload: cursorPayloadRef.current,
        })
      },
    }

    return () => {
      room.cursor = undefined
      pendingRemoteCursorsRef.current = {}
      latestPointerPositionRef.current = null

      if (sendFrameRef.current !== null) {
        cancelAnimationFrame(sendFrameRef.current)
        sendFrameRef.current = null
      }

      if (flushRemoteFrameRef.current !== null) {
        cancelAnimationFrame(flushRemoteFrameRef.current)
        flushRemoteFrameRef.current = null
      }
    }
  }, [room, scheduleRemoteCursorFlush])

  useEffect(() => {
    window.addEventListener('pointermove', handlePointerMove, { passive: true })

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
    }
  }, [handlePointerMove])

  return { cursors }
}
