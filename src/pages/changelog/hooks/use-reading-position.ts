import { useLayoutEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

const positions = new Map<string, number>()

export function useReadingPosition() {
  const pageRef = useRef<HTMLDivElement>(null)
  const { key } = useLocation()
  const entryKeyRef = useRef(key)

  useLayoutEffect(() => {
    const viewport = pageRef.current?.closest<HTMLElement>(
      '[data-route-viewport]',
    )

    if (!viewport) return

    const entry = entryKeyRef.current

    viewport.scrollTop = positions.get(entry) ?? 0

    const remember = () => {
      if (!viewport.inert) positions.set(entry, viewport.scrollTop)
    }

    viewport.addEventListener('scroll', remember, { passive: true })

    return () => viewport.removeEventListener('scroll', remember)
  }, [])

  return { pageRef, restoring: !!positions.get(key) }
}
