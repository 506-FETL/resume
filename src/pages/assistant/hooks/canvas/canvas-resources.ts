import { refreshQueries, workspaceQueryClient } from '@/lib/data/query-client'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { listAssistantJobOverviews } from '@/modules/tracker/adapters/jobs-service'
import useTrackerStore from '@/modules/tracker/store'
import useUserStore from '@/modules/identity/store'

const BOARD_PAGE_SIZE = 20
const canvas = 'assistant-canvas'

export const resumeKey = [canvas, 'resume'] as const

export const jobsKey = [canvas, 'jobs'] as const

export function invalidateCanvasSnapshot() {
  refreshQueries({ queryKey: resumeKey })
}

useUserStore.subscribe((state, previous) => {
  if (state.currentUser?.id !== previous.currentUser?.id)
    workspaceQueryClient.removeQueries({ queryKey: [canvas] })
})

subscribeResumeReadChanges(invalidateCanvasSnapshot)

useTrackerStore.subscribe((state, previous) => {
  if (state.jobs !== previous.jobs) refreshQueries({ queryKey: jobsKey })
})

export async function loadCanvasBoard(page: number) {
  const rows = await listAssistantJobOverviews(
    BOARD_PAGE_SIZE + 1,
    page * BOARD_PAGE_SIZE,
  )

  return {
    page,
    rows: rows.slice(0, BOARD_PAGE_SIZE),
    hasMore: rows.length > BOARD_PAGE_SIZE,
  }
}
