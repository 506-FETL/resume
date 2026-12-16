import { BookmarkPlus, Check } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import useHistoryStore from '../../store'
import { getCurrentSyncState } from '../../utils'
import SaveVersionDialog from '../save-version-dialog'

export function SaveHistoryButton({
  activeResumeId,
}: {
  activeResumeId: string | null
}) {
  const setOpen = useHistoryStore((state) => state.setSaveDialogOpen)

  const canSave = useHistoryStore((state) =>
    Boolean(
      state.currentResume &&
      state.currentResume.resumeId === activeResumeId &&
      !state.currentResumeLoading &&
      !state.currentResumeError &&
      state.versionSummaryReady &&
      state.versionTotal !== null &&
      (state.versionTotal === 0 || state.latestVersion !== null) &&
      !state.savingCurrent,
    ),
  )

  const firstVersion = useHistoryStore(
    (state) =>
      state.currentResume?.resumeId === activeResumeId &&
      state.versionSummaryReady &&
      state.versionTotal === 0,
  )

  return (
    <Button
      className='shrink-0'
      disabled={!canSave}
      onClick={() => setOpen(true)}
    >
      <BookmarkPlus data-icon='inline-start' />
      {firstVersion ? '保存首个版本' : '保存当前版本'}
    </Button>
  )
}

export default function HistoryHeaderActions({
  activeResumeId,
}: {
  activeResumeId: string
}) {
  const open = useHistoryStore((s) => s.saveDialogOpen)
  const setOpen = useHistoryStore((s) => s.setSaveDialogOpen)

  const syncedVersion = useHistoryStore((s) =>
    s.resumeId === activeResumeId &&
    s.versionSummaryReady &&
    getCurrentSyncState(s.currentResume, s.latestVersion).synced
      ? s.latestVersion?.version_no
      : null,
  )

  const hasSaved = useHistoryStore(
    (s) => s.resumeId === activeResumeId && Boolean(s.versionTotal),
  )

  useEffect(() => () => setOpen(false), [activeResumeId, setOpen])

  return (
    <>
      {syncedVersion ? (
        <div
          role='status'
          className='flex items-center gap-1.5 text-xs text-muted-foreground'
        >
          <Check className='size-4' />
          已保存至 V{syncedVersion}
        </div>
      ) : (
        hasSaved && <SaveHistoryButton activeResumeId={activeResumeId} />
      )}
      <SaveVersionDialog open={open} onOpenChange={setOpen} />
    </>
  )
}
