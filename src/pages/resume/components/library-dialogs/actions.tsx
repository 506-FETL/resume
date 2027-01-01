import { useLayoutEffect, useRef, type RefObject } from 'react'
import { isResumeLibrary } from '@/routes/policy'
import { useLocation } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import useResumeListStore from '@/modules/resume/library/store'
import useQuickShare from '@/modules/share/store/quick-dialog'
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
    showSyncDialog,
    deriveTarget,
    openDeriveFor,
    derivedJobsOpen,
    setDerivedJobsOpen,
  } = useResumeListStore(
    useShallow((s) => ({
      showSyncDialog: s.showSyncDialog,
      deriveTarget: s.deriveTarget,
      openDeriveFor: s.openDeriveFor,
      derivedJobsOpen: s.derivedJobsOpen,
      setDerivedJobsOpen: s.setDerivedJobsOpen,
    })),
  )

  const shareOpenForResumeId = useQuickShare((s) => s.target?.resumeId)
  const location = useLocation()
  const active = isResumeLibrary(location.pathname)

  const activeJobRef = useRef<JobContext | null | undefined>(undefined)

  useLayoutEffect(() => {
    if (!active) return

    activeJobRef.current = jobContext

    return () => {
      activeJobRef.current = undefined

      const share = useQuickShare.getState()
      const library = useResumeListStore.getState()

      // StrictMode 会立即重挂当前页面。只关闭离开时的窗口，已提交任务继续运行。
      queueMicrotask(() => {
        if (activeJobRef.current === jobContext) return

        if (share.target && share.target === useQuickShare.getState().target)
          share.closeDialog()
        if (
          library.deriveTarget &&
          library.deriveTarget === useResumeListStore.getState().deriveTarget
        )
          library.openDeriveFor(null)
        if (library.derivedJobsOpen) library.setDerivedJobsOpen(false)
      })
    }
  }, [active, jobContext])

  // 保留退出动画期间的内容。
  const lastTargetRef = useRef(deriveTarget)

  if (deriveTarget) lastTargetRef.current = deriveTarget
  if (!active) return null

  const target = lastTargetRef.current
  const closeVariant = () => openDeriveFor(null)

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

      {target && (
        <LibraryVariantDialog
          key={target.parentResumeId}
          open={Boolean(deriveTarget)}
          onClose={closeVariant}
        >
          {(VariantDialog, opener) => (
            <VariantDialog
              returnFocusTo={
                opener?.closest('[data-creation-job-source]')
                  ? creationOpener
                  : opener
              }
              open={Boolean(deriveTarget)}
              onClose={closeVariant}
              target={target}
              resumes={resumes}
              jobContext={jobContext}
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
            onShowProgress={({ parentResumeId, job }) => {
              const same =
                job?.id === jobContext?.id && job?.jdText === jobContext?.jdText

              openDeriveFor(
                parentResumeId,
                same
                  ? undefined
                  : { jobId: job?.id, jdText: job?.jdText ?? '' },
              )
            }}
          />
        )}
      </LibraryTasksDialog>
    </>
  )
}
