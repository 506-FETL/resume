import { AnimatePresence, motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { useWinterScene } from '../../../hooks/use-winter-scene'
import { SNOWMAN_PATHS } from './snowman'
import './companion.css'

const FUR = '#d97857'
const FUR_SHADE = '#c36a4d'
const EYE = '#191917'
const SNOW = '#edf5fb'
const SNOW_SHADE = '#d3e5f3'

export default function WinterCompanion() {
  const { active } = useWinterScene()
  const reduceMotion = useReducedMotion()

  return (
    <AnimatePresence initial={false}>
      {active && (
        <motion.div
          key='companion'
          aria-hidden
          className='pointer-events-none flex items-end justify-end overflow-hidden pr-6'
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 40, opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{
            duration: reduceMotion ? 0 : DURATION.base,
            ease: EASE.out,
          }}
        >
          <svg
            data-winter-companion
            data-reduced-motion={reduceMotion || undefined}
            viewBox='0 0 34 26'
            width={51}
            height={39}
            shapeRendering='crispEdges'
            className='shrink-0'
          >
            {SNOWMAN_PATHS.map(({ name, color, d }) => (
              <path key={name} fill={color} d={d} />
            ))}
            <path fill={FUR_SHADE} d='M16 21h2v5h-2z' />
            <path fill={FUR} d='M20 21h2v5h-2zM26 21h2v5h-2zM30 21h2v5h-2z' />
            <g data-part='body'>
              <path fill={FUR_SHADE} d='M16 10h2v12h-2zM32 14h2v4h-2z' />
              <path fill={FUR} d='M18 10h14v12h-14z' />
              <g data-part='gaze'>
                <g data-part='eyes'>
                  <path fill={EYE} d='M20 12h2v2h-2zM30 12h2v2h-2z' />
                </g>
              </g>
              <g data-part='snow-first'>
                <path fill={SNOW} d='M23 8h2v1h-2z' />
                <path fill={SNOW_SHADE} d='M22 9h4v1h-4z' />
              </g>
              <g data-part='snow-second'>
                <path fill={SNOW} d='M27 8h1v1h-1z' />
                <path fill={SNOW_SHADE} d='M26 9h3v1h-3z' />
              </g>
              <rect
                data-part='arm'
                fill={FUR}
                x={14}
                y={14}
                width={4}
                height={4}
              />
            </g>
          </svg>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
