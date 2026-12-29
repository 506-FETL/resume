import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { isResumeLibrary } from '@/routes/policy'
import { useLocation, useNavigate } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import useResumeListStore from '@/store/resume-library'
import useShareStore from '@/modules/share/flows/store'
import useCurrentResumeStore from '@/store/resume/current'
import { useDeriveJd } from '../../hooks/use-derive-jd'
import type { JobContext } from '@/store/tracker/job-context'
import type { ResumeItem } from '@/store/resume-library/items/item'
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
    libraryParents,
    libraryOptions,
    derivePendingFor,
    deriveRequestId,
    openDeriveFor,
    derivedJobsOpen,
    setDerivedJobsOpen,
  } = useResumeListStore(
    useShallow((s) => ({
      libraryGeneration: s.libraryGeneration,
      showSyncDialog: s.showSyncDialog,
      libraryParents: s.libraryParents,
      libraryOptions: s.libraryOptions,
      derivePendingFor: s.derivePendingFor,
      deriveRequestId: s.deriveRequestId,
      openDeriveFor: s.openDeriveFor,
      derivedJobsOpen: s.derivedJobsOpen,
      setDerivedJobsOpen: s.setDerivedJobsOpen,
    })),
  )

  const setCurrentResume = useCurrentResumeStore((s) => s.setCurrentResume)
  const shareOpenForResumeId = useShareStore((s) => s.openForResumeId)
  const navigate = useNavigate()
  const location = useLocation()
  const active = isResumeLibrary(location.pathname)

  const visit = useMemo(
    () => ({
      active,
      jobContext,
      libraryGeneration,
      navigation: location.key,
      handoff: location.state?.deriveRequestId,
    }),
    [active, jobContext, libraryGeneration, location.key, location.state],
  )

  const [otherTask, setOtherTask] = useState<{
    visit: typeof visit
    requestId: number
    jobId?: string
    jdText?: string
    retryDraftId?: string
  } | null>(null)

  const progress =
    otherTask?.visit === visit &&
    otherTask.requestId === deriveRequestId &&
    derivePendingFor
      ? otherTask
      : null

  const variantJob = progress ? null : jobContext

  const currentVisitRef = useRef<typeof visit | null>(null)

  useLayoutEffect(() => {
    if (!visit.active) return

    currentVisitRef.current = visit

    return () => {
      currentVisitRef.current = null

      const share = useShareStore.getState()
      const library = useResumeListStore.getState()

      // StrictMode 会立即重新挂载同一次访问。只收起旧窗口，不中止已提交的任务。
      queueMicrotask(() => {
        if (
          currentVisitRef.current === visit ||
          useResumeListStore.getState().libraryGeneration !==
            visit.libraryGeneration
        )
          return

        const current = useShareStore.getState()

        if (
          share.openForResumeId &&
          share.dialogRequestId === current.dialogRequestId
        ) {
          if (
            share.settingsDialogOpen &&
            current.settingsShareId === share.settingsShareId
          )
            share.closeSettingsDialog()
          if (
            share.archiveDialogOpen &&
            current.archiveShareId === share.archiveShareId
          )
            share.closeArchiveDialog()
          if (
            share.deleteDialogOpen &&
            current.deleteShareId === share.deleteShareId
          )
            share.closeDeleteDialog()
          if (
            share.versionDialogOpen &&
            current.versionShareId === share.versionShareId
          )
            share.closeVersionDialog()

          share.closeDialog()
        }

        // 创建选稿先打开定制，再移除旧链接动作。只交接这次打开，不保留后续换岗前的窗口。
        const next = currentVisitRef.current

        const handedOff =
          next?.navigation !== visit.navigation &&
          next?.jobContext === visit.jobContext &&
          next?.handoff === library.deriveRequestId

        if (
          !handedOff &&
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

  const pendingResume = useMemo(
    () =>
      derivePendingFor
        ? (resumes.find((r) => r.resume_id === derivePendingFor) ??
          libraryParents[derivePendingFor] ??
          libraryOptions.find((r) => r.resume_id === derivePendingFor) ??
          null)
        : null,
    [derivePendingFor, resumes, libraryParents, libraryOptions],
  )

  // 本机稿可由不同账户使用。仅明确重试时读取它保存的职位描述。
  const local =
    pendingResume?.isOffline ||
    isOfflineResumeId(deriveDialogParentId ?? undefined)

  const bindingJob = local ? null : variantJob

  const descriptionId =
    !local &&
    !jobContext &&
    !progress &&
    (pendingResume?.linked_jd_excerpt ||
      pendingResume?.linked_jd_text ||
      pendingResume?.derived_status)
      ? derivePendingFor
      : null

  const deriveJd = useDeriveJd(
    active ? (progress?.retryDraftId ?? descriptionId) : null,
    Boolean(progress?.retryDraftId),
  )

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
        onClose={() => useShareStore.getState().closeDialog()}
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
          {(JdVariantDialog, opener) => (
            <JdVariantDialog
              returnFocusTo={
                opener?.closest('[data-creation-job-source]')
                  ? creationOpener
                  : opener
              }
              open={Boolean(derivePendingFor)}
              onOpenChange={(o) => {
                if (!o) closeVariant()
              }}
              parentResumeId={deriveDialogParentId}
              sourceResume={pendingResume}
              recentJds={[]}
              initialJd={
                progress?.jdText ?? variantJob?.jdText ?? deriveJd.text
              }
              retryDraft={deriveJd.retryDraft}
              initialJdLoading={deriveJd.loading}
              initialJdError={deriveJd.error}
              onRetryInitialJd={deriveJd.retry}
              jobId={bindingJob?.id}
              taskJobId={progress?.jobId ?? variantJob?.id}
              onOpenResume={(draftId) => {
                const target = resumes.find((r) => r.resume_id === draftId)

                setCurrentResume(draftId, target?.type ?? 'default')

                navigate(
                  bindingJob
                    ? jobContextUrl('/resume/editor', bindingJob.id)
                    : '/resume/editor',
                )
              }}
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
