import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { timelineQuery } from './queries'
import useUserStore from '@/modules/identity/store'
import { readCurrentResume } from './readers'
import { initialTimeline, showVersionPage } from './timeline'
import type { Get, HistoryDataSlice, HistoryRuntime, Set } from './types'
import { createVersionActions } from './version-actions'

export function createHistoryDataSlice(set: Set, get: Get): HistoryDataSlice {
  const runtime: HistoryRuntime = {
    replaceKnownVersions: true,
    requestId: 0,
    accountId: useUserStore.getState().currentUser?.id ?? null,
  }

  return {
    resetAccount(nextAccountId) {
      if (runtime.accountId === nextAccountId) return

      runtime.accountId = nextAccountId
      runtime.requestId += 1
      client.removeQueries({ queryKey: ['history'] })
      runtime.replaceKnownVersions = true

      set({
        snapshotGeneration: runtime.requestId,
        resumeId: null,
        currentResume: null,
        saveDialogOpen: false,
        ...initialTimeline,
        error: null,
        currentResumeLoading: false,
        currentResumeError: null,
        currentResumeMissing: false,
        savingCurrent: false,
        savingMetadata: false,
        restoring: false,
        deletingVersionId: null,
      })
    },
    resumeId: null,
    currentResume: null,
    ...initialTimeline,
    snapshotGeneration: 0,
    error: null,
    currentResumeLoading: false,
    currentResumeError: null,
    currentResumeMissing: false,
    async init(resumeId) {
      const activeRequestId = ++runtime.requestId
      const sameResume = get().resumeId === resumeId

      client.removeQueries({ queryKey: ['history'] })
      runtime.replaceKnownVersions = true

      set({
        snapshotGeneration: activeRequestId,
        resumeId: resumeId ?? null,
        savingCurrent: false,
        savingMetadata: false,
        restoring: false,
        deletingVersionId: null,
        error: null,
        versionSummaryReady: false,
        ...(!sameResume && {
          saveDialogOpen: false,
          currentResume: null,
          ...initialTimeline,
        }),
        currentResumeError: null,
        currentResumeMissing: false,
        versionsError: null,
      })

      if (!resumeId || isOfflineResumeId(resumeId)) {
        set({
          currentResumeLoading: false,
          versionsLoading: false,
          error: resumeId
            ? '当前仅支持查看云端简历的版本记录，请先同步到云端。'
            : null,
        })

        return
      }

      await Promise.all([
        readCurrentResume(runtime, set, get, resumeId, activeRequestId),
        showVersionPage(runtime, set, get, initialTimeline.versionFilter, 0),
      ])
    },
    async reload() {
      await get().init(get().resumeId)
    },
    async reloadCurrentResume() {
      const { resumeId, currentResumeLoading } = get()

      if (!resumeId || currentResumeLoading) return

      await readCurrentResume(runtime, set, get, resumeId, runtime.requestId)
    },
    async reloadVersions() {
      const { versionFilter, versionPage } = get()

      const { resumeId } = get()

      if (!resumeId) return

      client.removeQueries(
        timelineQuery(runtime, resumeId, versionFilter, versionPage),
      )

      await showVersionPage(runtime, set, get, versionFilter, versionPage)
    },
    showVersionPage: (filter, page) =>
      showVersionPage(runtime, set, get, filter, page),
    ...createVersionActions(runtime, set, get),
  }
}
