import { refreshQueries } from '@/lib/data/query-client'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { listAssistantJobOverviews } from '@/modules/tracker/adapters/jobs-service'
import { jobChanges } from '@/modules/tracker/application/changes'

const BOARD_PAGE_SIZE = 20
const canvas = 'assistant-canvas'

export const resumeKey = [canvas, 'resume'] as const

export const jobsKey = [canvas, 'jobs'] as const

export function invalidateCanvasSnapshot() {
  refreshQueries({ queryKey: resumeKey })
}

subscribeResumeReadChanges(invalidateCanvasSnapshot)
jobChanges.subscribe(() => refreshQueries({ queryKey: jobsKey }))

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
