import {
  type ComponentProps,
  type RefObject,
  useLayoutEffect,
  useState,
} from 'react'
import StaticResumePaper from '@/components/resume/static-resume-paper'
import { useReducedMotion } from '@/hooks/use-reduced-motion'

export type OutgoingPaper = ComponentProps<typeof StaticResumePaper>['paper']

export default function DepartingPaper({
  departingRef,
}: {
  departingRef: RefObject<OutgoingPaper | null>
}) {
  const reduced = useReducedMotion()
  const [outgoing, setOutgoing] = useState<OutgoingPaper>()

  useLayoutEffect(() => {
    if (reduced) setOutgoing(undefined)
    else if (departingRef.current) setOutgoing(departingRef.current)

    departingRef.current = null
  }, [departingRef, reduced])

  if (!outgoing || reduced) return null

  return (
    <div
      aria-hidden
      inert
      className='history-departing'
      onAnimationEnd={(event) => {
        if (
          event.target === event.currentTarget &&
          event.animationName === 'history-tuck'
        )
          setOutgoing(undefined)
      }}
    >
      <StaticResumePaper paper={outgoing} />
    </div>
  )
}
