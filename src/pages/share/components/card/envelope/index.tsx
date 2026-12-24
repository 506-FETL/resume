import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'

export default function Envelope({
  open,
  selected,
}: {
  open: boolean
  selected: boolean
}) {
  const reduced = useReducedMotion()
  const duration = reduced ? 0 : open ? DURATION.base : DURATION.fast
  const highlighted = open || selected

  return (
    <motion.svg
      aria-hidden
      viewBox='0 0 48 48'
      initial={false}
      animate={open ? 'open' : 'closed'}
      variants={{
        closed: { rotate: 0, scale: 0.86, y: -4 },
        open: { rotate: -5, scale: 1, y: 0 },
      }}
      transition={{ duration, ease: EASE.out }}
      stroke='currentColor'
      fill='none'
      strokeWidth='1.65'
      strokeLinejoin='round'
      strokeLinecap='round'
      className={
        'size-10 @min-[440px]/links:size-12 ' +
        (highlighted ? 'text-[#27251f]' : 'text-muted-foreground/75')
      }
    >
      <motion.g
        variants={{ closed: { y: 12, opacity: 0 }, open: { y: 0, opacity: 1 } }}
        transition={{ duration, ease: EASE.out }}
      >
        <path d='M5 18 22 5Q24 3 26 5L43 18V25H5Z' fill='#e6a03e' />
        <g transform='rotate(-5 24 24)'>
          <rect x='10' y='8' width='27' height='19' rx='1.5' fill='#fffdf6' />
          <path d='M15 14H31M15 18H26' strokeWidth='1.25' />
        </g>
      </motion.g>
      <path
        d='M5 18 24 29 43 18V38Q43 40 41 40H7Q5 40 5 38Z'
        fill={highlighted ? '#ffd677' : 'var(--muted)'}
      />
      <path
        d='M6 39.5 22 27Q24 25 26 27L42 39.5Q42 40 40 40H8Q6 40 6 39.5Z'
        fill={highlighted ? '#f8bd48' : 'var(--muted)'}
      />
      <motion.path
        variants={{ closed: { opacity: 1 }, open: { opacity: 0 } }}
        transition={{ duration: reduced ? 0 : DURATION.fast, ease: EASE.out }}
        d='M5 18H43L26 30Q24 31.5 22 30Z'
        fill={highlighted ? '#ffe09a' : 'var(--background)'}
      />
    </motion.svg>
  )
}
