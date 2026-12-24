import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'

export type ChoiceType = 'import' | 'profile' | 'blank' | 'job'

function Paper({ blank = false }: { blank?: boolean }) {
  return (
    <>
      <path
        d='M24 9h31l11 11v41a3 3 0 0 1-3 3H24a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3Z'
        fill='#fff'
      />
      <path d='M55 9v11h11' fill='#edece8' />
      {!blank && (
        <>
          <circle cx='34' cy='24' r='5' fill='#ffcb5a' />
          <path d='M44 25h11M29 36h28M29 44h19M29 52h24' strokeWidth='2.6' />
        </>
      )}
    </>
  )
}

const pictures = {
  import: (
    <>
      <path d='M11 60V24a4 4 0 0 1 4-4h17l7 7h36q4 0 4 4v29Z' fill='#eca42a' />
      <g transform='translate(4 -4) rotate(10 43 34)'>
        <Paper />
      </g>
      <path d='M8 35h74l-4 25q-.5 4-5 4H16q-4 0-4.5-4Z' fill='#ffca50' />
      <path d='M45 57V42m-7 7 7-7 7 7' strokeWidth='3' />
    </>
  ),
  profile: (
    <>
      <path transform='rotate(-11 39 37)' d='M16 13h44v50H16z' fill='#ffca50' />
      <g transform='translate(3 -1) rotate(9 43 34)'>
        <Paper />
      </g>
      <path
        d='M68 34q2 12 13 14-11 2-13 14-2-12-13-14 11-2 13-14Z'
        fill='#ffca50'
      />
      <path d='M79 28v8m-4-4h8' />
    </>
  ),
  blank: (
    <>
      <g transform='rotate(-6 42 34)'>
        <Paper blank />
      </g>
      <path d='M31 26h15M31 34h7' stroke='#c4c3bd' strokeWidth='2.7' />
      <g transform='rotate(40 62 42)'>
        <path d='M55 23h14v36l-7 10-7-10Z' fill='#fff4dd' />
        <path d='M55 23h14v34H55z' fill='#ffca50' />
        <path d='M55 23v-5q0-3 3-3h8q3 0 3 3v5Z' fill='#fff' />
        <path d='M62 23v34M59 65h6' />
      </g>
    </>
  ),
  job: (
    <>
      <g transform='translate(-6) rotate(-8 43 34)'>
        <Paper />
      </g>
      <circle cx='60' cy='44' r='22' fill='#ffca50' />
      <circle cx='60' cy='44' r='14' fill='white' />
      <circle cx='60' cy='44' r='5' fill='#ffca50' />
      <path d='m60 44 22-22M73 31l1-9 10-10-1 9 9-1-10 10Z' fill='#ffca50' />
    </>
  ),
}

export function ChoiceArt({
  type,
  className,
}: {
  type: ChoiceType
  className?: string
}) {
  const reduced = useReducedMotion()

  return (
    <svg
      aria-hidden
      viewBox='0 0 96 80'
      fill='none'
      stroke='#262621'
      strokeWidth='2.25'
      strokeLinejoin='round'
      strokeLinecap='round'
      className={cn(
        'size-auto h-12 w-14 shrink-0 overflow-visible sm:h-16 sm:w-19',
        className,
      )}
    >
      <ellipse
        fill='currentColor'
        opacity='.09'
        stroke='none'
        cx='46'
        cy='70'
        rx='33'
        ry='3'
      />
      <g
        className={cn(
          'origin-center',
          !reduced &&
            'transition-transform duration-(--ui-motion-base) ease-(--ui-motion-enter-ease) group-hover/choice:-translate-y-1 group-hover/choice:-rotate-3 group-focus-visible/choice:-translate-y-1 group-data-dragging/choice:-translate-y-2',
        )}
      >
        {pictures[type]}
      </g>
    </svg>
  )
}
