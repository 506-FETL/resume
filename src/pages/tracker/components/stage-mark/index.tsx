import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { STAGE_ICON } from '../drawer/stage-menu/const'

export function StageMark({ status }: { status: ApplicationStatus }) {
  const Icon = STAGE_ICON[status]

  return <Icon aria-hidden strokeWidth={1.8} className='size-4 shrink-0' />
}
