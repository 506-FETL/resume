import {
  type ComponentProps,
  type CSSProperties,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import StaticResumePaper from '@/modules/template/flows/components/resume/static-resume-paper'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'

export type OutgoingPaper = ComponentProps<
  typeof StaticResumePaper
>['paper'] & {
  top: number
  transform: string
  opacity: string
}

export default function DepartingPaper({
  departingRef,
}: {
  departingRef: RefObject<OutgoingPaper | null>
}) {
  const reduced = useReducedMotion()
  const paperRef = useRef<HTMLDivElement>(null)
  const [outgoing, setOutgoing] = useState<OutgoingPaper>()

  useLayoutEffect(() => {
    if (reduced) setOutgoing(undefined)
    else if (departingRef.current) setOutgoing(departingRef.current)

    departingRef.current = null
  }, [departingRef, reduced])

  useLayoutEffect(() => {
    const stack = paperRef.current?.parentElement
    const stage = stack?.closest<HTMLElement>('.history-stage')

    if (!stack || !stage || !outgoing) return

    // 窄屏的说明在纸堆上方，换稿时行数可能不同。
    const offset = outgoing.top - stack.getBoundingClientRect().top

    if (Math.abs(offset) < 1) return

    stage.style.setProperty('--history-offset', `${offset}px`)

    return () => {
      stage.style.removeProperty('--history-offset')
    }
  }, [outgoing])

  if (!outgoing || reduced) return null

  const style = {
    transform: outgoing.transform,
    '--history-ink': outgoing.opacity,
  } as CSSProperties

  return (
    <div
      ref={paperRef}
      aria-hidden
      inert
      className='history-departing'
      style={style}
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
