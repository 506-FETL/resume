import { invalidateCanvasResumes } from './canvas-resume'
import { create } from 'zustand'
import { refreshQueries, workspaceQueryClient } from '@/lib/data/query-client'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { listAssistantJobOverviews } from '@/modules/tracker/adapters/jobs-service'
import useTrackerStore from '@/modules/tracker/store'
import useUserStore from '@/modules/identity/store'

export const useCanvasResources = create(() => ({
  generation: 0,
  resumeRevision: 0,
  boardRevision: 0,
}))

let owner = useUserStore.getState().currentUser?.id ?? null

const BOARD_PAGE_SIZE = 20

export function invalidateCanvasSnapshot(resumeId?: string) {
  invalidateCanvasResumes(resumeId)

  useCanvasResources.setState((state) => ({
    resumeRevision: state.resumeRevision + 1,
  }))
}

export function invalidateCanvasBoard() {
  refreshQueries({ queryKey: ['assistant-board', owner] })

  useCanvasResources.setState((state) => ({
    boardRevision: state.boardRevision + 1,
  }))
}

useUserStore.subscribe((state) => {
  const nextOwner = state.currentUser?.id ?? null

  if (nextOwner === owner) return

  workspaceQueryClient.removeQueries({ queryKey: ['assistant-board'] })
  owner = nextOwner
  invalidateCanvasSnapshot()
  invalidateCanvasBoard()
  useCanvasResources.setState((state) => ({ generation: state.generation + 1 }))
})

subscribeResumeReadChanges(invalidateCanvasSnapshot)

useTrackerStore.subscribe((state, previous) => {
  if (state.jobs !== previous.jobs) invalidateCanvasBoard()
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
