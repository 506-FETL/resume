import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { motion } from 'motion/react'
import { useCrossListDragContext } from '@/components/ui/cross-list-drag'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { ColumnCard } from '../column-card'

export function JobOverlay({
  job,
  settling,
}: {
  job: JobApplication
  settling: boolean
}) {
  const reduceMotion = useReducedMotion()
  const { preview } = useCrossListDragContext()
  const tilted = !settling && !reduceMotion

  // 仅绕抓取点旋转内层卡片，外层保留原始坐标用于跟手和落位。
  return (
    <motion.div
      className='relative'
      style={{ transformOrigin: preview?.grabOrigin }}
      initial={{ transform: 'rotate(0deg)' }}
      animate={{ transform: tilted ? 'rotate(10deg)' : 'rotate(0deg)' }}
      transition={{
        duration: reduceMotion ? 0 : settling ? DURATION.fast : DURATION.base,
        ease: EASE.out,
      }}
    >
      <motion.div
        aria-hidden='true'
        initial={false}
        animate={{ opacity: settling ? 0 : 1 }}
        transition={{
          duration: reduceMotion ? 0 : DURATION.base,
          ease: EASE.out,
        }}
        className='pointer-events-none absolute inset-0 rounded-[14px] shadow-[0_12px_28px_-6px_rgb(0_0_0/0.16),0_3px_8px_-2px_rgb(0_0_0/0.08)] dark:shadow-black/35'
      />
      <ColumnCard job={job} overlay />
    </motion.div>
  )
}
