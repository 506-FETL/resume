import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { isResumeLibrary } from '@/routes/policy'
import { useLocation } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import useResumeListStore from '@/modules/resume/library/store'
import useQuickShare from '@/modules/share/store/quick-dialog'
import type { VariantTask } from './variant-dialog'
import type { JobContext } from '@/modules/tracker/store/job-context'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import {
  LibraryShareDialog,
  LibrarySyncDialog,
  LibraryTasksDialog,
  LibraryVariantDialog,
} from './dialogs'

export function LibraryActions({
  creationOpener,
  resultsRef,
  jobContext,
  resumes,
}: {
  creationOpener: HTMLElement | null
  resultsRef: RefObject<HTMLDivElement | null>
  jobContext: JobContext | null
  resumes: ResumeItem[]
}) {
  const {
    libraryGeneration,
    showSyncDialog,
    derivePendingFor,
    deriveRequestId,
    openDeriveFor,
    derivedJobsOpen,
    setDerivedJobsOpen,
  } = useResumeListStore(
    useShallow((s) => ({
      libraryGeneration: s.libraryGeneration,
      showSyncDialog: s.showSyncDialog,
      derivePendingFor: s.derivePendingFor,
      deriveRequestId: s.deriveRequestId,
      openDeriveFor: s.openDeriveFor,
      derivedJobsOpen: s.derivedJobsOpen,
      setDerivedJobsOpen: s.setDerivedJobsOpen,
    })),
  )

  const shareOpenForResumeId = useQuickShare((s) => s.target?.resumeId)
  const location = useLocation()
  const active = isResumeLibrary(location.pathname)

  const visit = useMemo(
    () => ({
      active,
      jobContext,
      libraryGeneration,
    }),
    [active, jobContext, libraryGeneration],
  )

  const [otherTask, setOtherTask] = useState<
    (VariantTask & { visit: typeof visit; requestId: number }) | null
  >(null)

  const progress =
    otherTask?.visit === visit &&
    otherTask.requestId === deriveRequestId &&
    derivePendingFor
      ? otherTask
      : null

  const currentVisitRef = useRef<typeof visit | null>(null)

  useLayoutEffect(() => {
    if (!visit.active) return

    currentVisitRef.current = visit

    return () => {
      currentVisitRef.current = null

      const share = useQuickShare.getState()
      const library = useResumeListStore.getState()

      // StrictMode 会立即重新挂载同一次访问。只收起旧窗口，不中止已提交的任务。
      queueMicrotask(() => {
        if (
          currentVisitRef.current === visit ||
          useResumeListStore.getState().libraryGeneration !==
            visit.libraryGeneration
        )
          return

        if (share.target && share.target === useQuickShare.getState().target)
          share.closeDialog()

        if (
          library.derivePendingFor &&
          useResumeListStore.getState().deriveRequestId ===
            library.deriveRequestId
        )
          library.openDeriveFor(null)
        if (library.derivedJobsOpen) library.setDerivedJobsOpen(false)
      })
    }
  }, [visit])

  const retainedDeriveParentIdRef = useRef<string | null>(derivePendingFor)

  if (derivePendingFor) {
    retainedDeriveParentIdRef.current = derivePendingFor
  }

  const deriveDialogParentId =
    derivePendingFor ?? retainedDeriveParentIdRef.current

  if (!active) return null

  function closeVariant() {
    const current = useResumeListStore.getState()

    if (
      current.deriveRequestId !== deriveRequestId ||
      current.derivePendingFor !== deriveDialogParentId
    )
      return

    setOtherTask(null)
    openDeriveFor(null)
  }

  return (
    <>
      <LibraryShareDialog
        open={Boolean(shareOpenForResumeId)}
        onClose={() => useQuickShare.getState().closeDialog()}
      >
        {(QuickDialog, opener) => (
          <QuickDialog
            returnFocusTo={opener}
            getSnapshot={async () => {
              if (!shareOpenForResumeId) throw new Error('未选择简历')

              const { getResumeSnapshotById } =
                await import('@/modules/share/flows/publication/source')

              return getResumeSnapshotById(shareOpenForResumeId)
            }}
          />
        )}
      </LibraryShareDialog>

      {deriveDialogParentId && (
        <LibraryVariantDialog
          key={`${libraryGeneration}:${deriveRequestId}`}
          open={Boolean(derivePendingFor)}
          onClose={closeVariant}
        >
          {(VariantDialog, opener) => (
            <VariantDialog
              returnFocusTo={
                opener?.closest('[data-creation-job-source]')
                  ? creationOpener
                  : opener
              }
              open={Boolean(derivePendingFor)}
              onClose={closeVariant}
              parentResumeId={deriveDialogParentId}
              resumes={resumes}
              jobContext={jobContext}
              task={progress}
            />
          )}
        </LibraryVariantDialog>
      )}
      <LibrarySyncDialog
        open={showSyncDialog}
        onClose={() => useResumeListStore.getState().setShowSyncDialog(false)}
      >
        {(SyncResumesDialog, opener) => (
          <SyncResumesDialog returnFocusTo={opener} resultsRef={resultsRef} />
        )}
      </LibrarySyncDialog>
      <LibraryTasksDialog
        open={derivedJobsOpen}
        onClose={() => setDerivedJobsOpen(false)}
      >
        {(DerivedJobsDialog, opener) => (
          <DerivedJobsDialog
            returnFocusTo={opener}
            open={derivedJobsOpen}
            onOpenChange={setDerivedJobsOpen}
            onRetryDraft={(parentId, retryDraftId) => {
              if (currentVisitRef.current !== visit) return

              openDeriveFor(parentId)

              setOtherTask({
                visit,
                requestId: useResumeListStore.getState().deriveRequestId,
                retryDraftId,
              })
            }}
            onShowProgress={({ parentResumeId, job }) => {
              if (currentVisitRef.current !== visit) return

              const same =
                job?.id === jobContext?.id && job?.jdText === jobContext?.jdText

              openDeriveFor(parentResumeId)

              setOtherTask(
                same
                  ? null
                  : {
                      visit,
                      requestId: useResumeListStore.getState().deriveRequestId,
                      jobId: job?.id,
                      jdText: job?.jdText ?? '',
                    },
              )
            }}
          />
        )}
      </LibraryTasksDialog>
    </>
  )
}
