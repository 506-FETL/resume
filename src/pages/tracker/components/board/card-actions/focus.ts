import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { TRACKER_SEARCH_INPUT_ID } from '../../../const'

export function focusColumn(status: ApplicationStatus) {
  const menu = document.querySelector<HTMLButtonElement>(
    '[data-stage-column="' + status + '"] [data-board-column-menu]',
  )

  const target = menu ?? document.getElementById(TRACKER_SEARCH_INPUT_ID)

  target?.focus({ preventScroll: true })
}
