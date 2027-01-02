import type { CheckSeverity } from '@/modules/optimization/domain/checks/types'
import type { CheckGeometry } from '../../../utils/check-geometry'
import { usePresence } from 'motion/react'
import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { CHECK_LEVELS } from '../../../utils/check-presentation'
import './style.css'

export default function CheckOutline({
  geometry,
  severity,
}: {
  geometry: CheckGeometry
  severity: CheckSeverity
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const name = `resume-check-${id}`
  const ink = CHECK_LEVELS[severity].previewInk
  const reduced = useReducedMotion()
  const [present, safeToRemove] = usePresence()

  useLayoutEffect(() => {
    if (!CSS.highlights || !geometry.text.length) return

    CSS.highlights.set(name, new Highlight(...geometry.text))

    return () => {
      CSS.highlights.delete(name)
    }
  }, [geometry.text, name])

  useEffect(() => {
    if (present) return

    const exit = !reduced && rootRef.current?.getAnimations()[0]

    if (!exit) {
      safeToRemove?.()

      return
    }

    // 动画被系统设置打断时也要释放等待中的下一条高亮。
    exit.onfinish = exit.oncancel = () => safeToRemove?.()

    return () => {
      exit.onfinish = exit.oncancel = null
    }
  }, [present, reduced, safeToRemove])

  return (
    <div
      ref={rootRef}
      aria-hidden
      className='pointer-events-none absolute inset-0 z-10 overflow-visible print:hidden'
      style={{ color: ink }}
      data-resume-check-highlight
      data-state={reduced ? undefined : present ? 'open' : 'closed'}
      data-severity={severity}
    >
      <style>{`@media screen {::highlight(${name}) {color: ${ink};}}`}</style>
      {geometry.rects.map((rect) => (
        <svg
          key={rect.id}
          className='absolute overflow-visible'
          width={rect.width + 8}
          height={rect.height + 4}
          style={{ left: rect.x - 4, top: rect.y - 2 }}
          fill='none'
        >
          <rect
            width={rect.width + 8}
            height={rect.height + 4}
            rx={4}
            pathLength={1}
            stroke='currentColor'
            strokeWidth={1.5}
            strokeDasharray={1}
          />
        </svg>
      ))}
    </div>
  )
}
