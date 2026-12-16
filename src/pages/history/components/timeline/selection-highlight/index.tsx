import { motion } from 'motion/react'
import { useHistoryMotion } from '../../../hooks/use-history-motion'

export default function SelectionHighlight() {
  const { reduceMotion, layout } = useHistoryMotion()

  return (
    <motion.span
      aria-hidden
      layoutId={reduceMotion ? undefined : 'history-version-selection'}
      transition={layout}
      className='history-marker'
    />
  )
}
