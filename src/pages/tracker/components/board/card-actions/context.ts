import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import { createContext, use } from 'react'

export interface DeleteTarget {
  job: JobApplication
  trigger: HTMLButtonElement
}

export interface CardActions {
  move: (jobId: string, status: ApplicationStatus) => void | Promise<void>
  select: (job: JobApplication, extend: boolean) => void
  requestDelete: (target: DeleteTarget) => void
}

export const CardActionsContext = createContext<CardActions | null>(null)

export function useBoardCardActions() {
  const actions = use(CardActionsContext)

  if (!actions) throw new Error('缺少看板卡片操作')

  return actions
}
