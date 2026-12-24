import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import HistoryHeaderActions from './actions'
import HistoryResumeSelector from './resume-selector'
import HistoryHeaderSummary from './summary'

interface HistoryHeaderProps {
  activeResumeId: string | null
  hasOptions: boolean
}

export default function HistoryHeader({
  activeResumeId,
  hasOptions,
}: HistoryHeaderProps) {
  const reduceMotion = useReducedMotion()

  return (
    <motion.header
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion ? 0 : DURATION.base,
        ease: EASE.out,
      }}
      className='history-heading'
    >
      <div className='min-w-0 self-start'>
        <HistoryHeaderSummary />
      </div>
      {activeResumeId && (
        <div className='history-save'>
          <HistoryHeaderActions activeResumeId={activeResumeId} />
        </div>
      )}

      {(activeResumeId || hasOptions) && (
        <div className='history-picker'>
          <HistoryResumeSelector value={activeResumeId} />
        </div>
      )}
    </motion.header>
  )
}
