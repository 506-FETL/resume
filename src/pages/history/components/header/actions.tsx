import { BookmarkPlus, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import useHistory from '../../store'
import { getCurrentSyncState } from '../../utils'
import SaveVersionDialog from '../save-version-dialog'

export function SaveHistoryButton({
  activeResumeId,
}: {
  activeResumeId: string | null
}) {
  const {
    currentResume,
    currentResumeLoading,
    currentResumeError,
    versionSummaryReady,
    versionTotal,
    latestVersion,
    savingCurrent,
    setSaveDialogOpen: setOpen,
  } = useHistory()

  const canSave =
    currentResume?.resumeId === activeResumeId &&
    !currentResumeLoading &&
    !currentResumeError &&
    versionSummaryReady &&
    versionTotal !== null &&
    (versionTotal === 0 || !!latestVersion) &&
    !savingCurrent

  const firstVersion = versionSummaryReady && versionTotal === 0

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
  const {
    saveDialogOpen: open,
    setSaveDialogOpen: setOpen,
    versionSummaryReady,
    currentResume,
    latestVersion,
    versionTotal,
  } = useHistory()

  const syncedVersion =
    versionSummaryReady &&
    getCurrentSyncState(currentResume, latestVersion).synced
      ? latestVersion?.version_no
      : null

  const hasSaved = !!versionTotal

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
