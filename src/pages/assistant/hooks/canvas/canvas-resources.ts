import { invalidateCanvasResumes } from './canvas-resume'
import { create } from 'zustand'
import { ReadCache } from '@/lib/data/read-cache'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import type { AssistantJobOverview } from '@/modules/tracker/contracts/reads'
import { listAssistantJobOverviews } from '@/modules/tracker/adapters/jobs-service'
import useTrackerStore from '@/store/tracker'
import useUserStore from '@/store/user'

export const useCanvasResources = create(() => ({
  generation: 0,
  resumeRevision: 0,
  boardRevision: 0,
}))

let owner = useUserStore.getState().currentUser?.id ?? null

const BOARD_PAGE_SIZE = 20

type BoardPage = {
  rows: AssistantJobOverview[]
  hasMore: boolean
}

const boardPages = new ReadCache<number, BoardPage>({
  ttlMs: 30_000,
  capacity: 8,
})

export function invalidateCanvasSnapshot(resumeId?: string) {
  invalidateCanvasResumes(resumeId)

  useCanvasResources.setState((state) => ({
    resumeRevision: state.resumeRevision + 1,
  }))
}

export function invalidateCanvasBoard() {
  boardPages.clear()

  useCanvasResources.setState((state) => ({
    boardRevision: state.boardRevision + 1,
  }))
}

useUserStore.subscribe((state) => {
  const nextOwner = state.currentUser?.id ?? null

  if (nextOwner === owner) return

  owner = nextOwner
  invalidateCanvasSnapshot()
  invalidateCanvasBoard()
  useCanvasResources.setState((state) => ({ generation: state.generation + 1 }))
})

subscribeResumeReadChanges(invalidateCanvasSnapshot)

useTrackerStore.subscribe((state, previous) => {
  if (state.jobs !== previous.jobs) invalidateCanvasBoard()
})

export function loadCanvasBoard(page: number) {
  return boardPages.read(page, async () => {
    const rows = await listAssistantJobOverviews(
      BOARD_PAGE_SIZE + 1,
      page * BOARD_PAGE_SIZE,
    )

    return {
      rows: rows.slice(0, BOARD_PAGE_SIZE),
      hasMore: rows.length > BOARD_PAGE_SIZE,
    }
  })
}
