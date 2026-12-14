import type { ActiveField } from './focus'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'

export type AuthMode = 'login' | 'signup' | 'recovery'

function Glove() {
  return (
    <g fill='#fff4d7'>
      <path d='M-11 13C-17 8 -23 -2 -19 -5Q-16 -8 -12 -3L-13 -14C-13 -20 -5 -20 -5 -14V-18C-5 -24 4 -24 4 -17V-14C5 -20 13 -18 13 -12L13 2Q13 10 8 14Z' />
      <path d='M-5 -14v7M4 -14v6M-11 -3q6 0 7 6' strokeWidth='2' />
      <rect x='-13' y='12' width='24' height='8' rx='4' fill='#fffdf7' />
    </g>
  )
}

function Letter({ sent }: { sent: boolean }) {
  return (
    <g transform='rotate(10)'>
      <rect x='-23' y='-16' width='46' height='33' rx='3' fill='#cddcf2' />
      <path d='M-21 15l16 -15M21 15L6 1' />
      <path d='M-22 -14L-3 1q3 3 6 0l19 -15Z' fill='#fffdf7' />
      {sent && (
        <g transform='translate(19 -12)'>
          <circle r='12' fill='#a6e1bb' />
          <path d='M-5 0l4 4 7 -8' />
        </g>
      )}
    </g>
  )
}

export function FolderMascot({
  mode,
  focus,
  emailLength,
  sent,
  error,
}: {
  mode: AuthMode
  focus: ActiveField
  emailLength: number
  sent: boolean
  error: boolean
}) {
  const reduced = useReducedMotion()
  const peek = focus === 'peek' && !sent
  const covered = (focus === 'password' || peek) && !sent
  const reading = focus === 'email' && !sent
  const letter = sent || mode === 'recovery'
  const wave = mode === 'login' && !focus && !error
  const glance = reading && !reduced ? Math.min(5, emailLength * 0.45 - 5) : 0
  const quick = { duration: reduced ? 0 : DURATION.base, ease: EASE.out }
  const sweep = { duration: reduced ? 0 : DURATION.slow, ease: EASE.out }

  return (
    <svg
      aria-hidden='true'
      data-eyes={covered ? (peek ? 'peeking' : 'covered') : 'open'}
      viewBox='0 0 208 136'
      fill='none'
      stroke='#232521'
      strokeWidth='3.2'
      strokeLinecap='round'
      strokeLinejoin='round'
      className='mx-auto h-28 max-w-full overflow-visible text-foreground [@media(max-height:740px)]:h-20 [@media(max-height:580px)]:h-14'
    >
      <path
        d='M37 53l22 -2 7 -13 44 -3 9 12 50 -3 -3 72 -119 4Z'
        fill='#e7a132'
      />
      <path d='M40 40l93 -20 15 80 -94 9Z' fill='#cddcf2' />
      <motion.g
        style={{ transformOrigin: '104px 98px' }}
        initial={
          reduced ? false : { transform: 'translateY(22px) rotate(-5deg)' }
        }
        animate={{
          transform: reduced
            ? 'none'
            : reading
              ? 'translateY(5px) rotate(0deg)'
              : covered
                ? 'translateY(0px) rotate(0deg)'
                : error
                  ? 'translateY(4px) rotate(-6deg)'
                  : 'translateY(0px) rotate(3deg)',
        }}
        transition={sweep}
      >
        <path d='M55 15h79l19 18v76H55Z' fill='#fffdf7' />
        <path d='M134 15v19l19 -1Z' fill='#f7dfa8' />
        <path d='M68 27h23m-23 8h13' strokeWidth='2' />
        <motion.g
          initial={false}
          animate={{
            transform: `translate(${glance}px, ${reading ? 4 : 0}px)`,
          }}
          transition={quick}
        >
          <g fill='#fac5ac' stroke='none'>
            <ellipse cx='74' cy='61' rx='7' ry='4' />
            <ellipse cx='133' cy='61' rx='7' ry='4' />
          </g>
          {sent ? (
            <path d='M77 54q5 -10 10 0m32 0q5 -10 10 0' />
          ) : (
            <g fill='#232521' stroke='none'>
              <ellipse cx='83' cy='51' rx='4.5' ry='6.5' />
              <ellipse cx='124' cy='51' rx='4.5' ry='6.5' />
              {covered && <circle cx='122.5' cy='48.5' r='1.6' fill='#fff' />}
            </g>
          )}
          <path d={error ? 'M98 63q6 -6 12 0' : 'M97 59q7 9 14 0'} />
        </motion.g>
      </motion.g>
      <path
        d='M31 71l48 -2 11 10 80 -5q6 0 5 7l-6 39q0 5 -6 5l-118 2q-6 0 -6 -6l-11 -44q-1 -5 3 -6Z'
        fill='#f8bd48'
      />
      <path d='M46 107l3 12 11 -1M92 85l59 -3' strokeWidth='2' />
      <path d='M89 95l33 -1v16l-33 1Z' fill='#fff4d7' />
      <path d='M98 103h14' strokeWidth='2' />
      {mode === 'signup' && !covered && !sent && (
        <g transform='translate(156 78) rotate(28)'>
          <path fill='#f8bd48' d='M-7 -49H7V17L0 32 -7 17Z' />
          <path fill='#fff4d7' d='M-7 17l7 -3 7 3 -7 15Z' />
          <path d='M-7 -40H7M0 -39V14' />
        </g>
      )}
      {letter && (
        <motion.g
          initial={false}
          animate={{
            transform: sent
              ? 'translate(164px, 40px) rotate(-16deg)'
              : 'translate(151px, 90px) rotate(-4deg)',
          }}
          transition={sweep}
        >
          <Letter sent={sent} />
        </motion.g>
      )}
      <motion.g
        initial={false}
        animate={{
          transform: covered
            ? 'translate(81px, 54px) rotate(25deg)'
            : 'translate(47px, 87px) rotate(-32deg)',
        }}
        transition={sweep}
      >
        <Glove />
      </motion.g>
      <motion.g
        initial={false}
        animate={{
          transform: peek
            ? 'translate(141px, 60px) rotate(-22deg)'
            : covered
              ? 'translate(126px, 54px) rotate(-25deg)'
              : wave
                ? 'translate(171px, 58px) rotate(14deg)'
                : sent
                  ? 'translate(163px, 72px) rotate(10deg)'
                  : 'translate(162px, 93px) rotate(32deg)',
        }}
        transition={covered && !peek ? quick : sweep}
      >
        <g transform='scale(-1 1)'>
          <motion.g
            style={{ transformOrigin: '0px 15px' }}
            initial={reduced ? false : { transform: 'rotate(0deg)' }}
            animate={{
              transform:
                wave && !reduced
                  ? [
                      'rotate(0deg)',
                      'rotate(22deg)',
                      'rotate(-12deg)',
                      'rotate(14deg)',
                      'rotate(0deg)',
                    ]
                  : 'rotate(0deg)',
            }}
            transition={{
              duration: wave && !reduced ? 0.64 : quick.duration,
              ease: EASE.out,
            }}
          >
            <Glove />
          </motion.g>
        </g>
      </motion.g>
      {wave && (
        <path
          d='M172 21l2 -8m9 13l8 -9m-2 17l8 -3'
          stroke='currentColor'
          strokeWidth='2.5'
        />
      )}
    </svg>
  )
}
