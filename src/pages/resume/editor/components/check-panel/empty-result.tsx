import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'

export function EmptyResult({ message }: { message: string }) {
  const reduced = useReducedMotion()

  return (
    <div
      role='status'
      className='flex flex-col items-center gap-4 pt-7 pb-5 text-center'
    >
      <svg
        viewBox='0 0 114 90'
        className='w-28 text-[#2b2925] dark:text-zinc-200'
        aria-hidden
      >
        <ellipse
          cx='56'
          cy='82'
          rx='38'
          ry='3'
          fill='currentColor'
          opacity='.08'
        />
        <g
          stroke='currentColor'
          strokeWidth='2.2'
          strokeLinejoin='round'
          strokeLinecap='round'
        >
          <rect
            x='31'
            y='13'
            width='46'
            height='61'
            rx='5'
            fill='#ffce59'
            transform='rotate(-11 54 44)'
          />
          <g transform='rotate(6 55 44)'>
            <path
              d='M37 8H67L80 21V69Q80 74 75 74H37Q32 74 32 69V13Q32 8 37 8Z'
              fill='white'
              stroke='#292825'
            />
            <path d='M67 9V21H79' fill='#e9e9e9' stroke='#292825' />
            <path d='M42 22H54M42 32H68M42 40H63M42 48H54' stroke='#292825' />
          </g>
          <path d='M14 30H20M17 27V33M92 18H100M96 14V22' />
          <circle cx='76' cy='60' r='17' fill='#ffce50' stroke='#292825' />
          <motion.path
            d='M68.5 60l5 5 10-11'
            stroke='#292825'
            strokeWidth='3.5'
            fill='none'
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{
              duration: reduced ? 0 : DURATION.slow,
              ease: EASE.out,
            }}
          />
        </g>
      </svg>
      <h3 className='text-base font-semibold'>{message}</h3>
    </div>
  )
}
