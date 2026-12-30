import type { RestoreSelection, RestoreStrategy } from '../../types'
import type { HistoryDetailPanelState } from './use-detail-panel-state'
import { GitCompare, MoreHorizontal, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SaveHistoryButton } from '../header/actions'
import { formatDateTime } from '@/utils/date'
import { SOURCE_META } from '../../const'
import { useHistoryMotion } from '../../hooks/use-history-motion'
import useHistory from '../../store'
import { getCurrentSyncState } from '../../utils'
import HistoryDialogs from '../dialogs'
import { deferDialog } from '@/components/deferred-dialog'
import CurrentOverview from './current-overview'
import EditVersion from './edit-version'
import HistoryVersionOverview from './history-overview'

const DeferredCompare = deferDialog(
  () => import('../compare-dialog'),
  '版本对比',
  'CompareDialog',
)

interface DetailHeaderProps {
  state: HistoryDetailPanelState
}

export default function DetailHeader({ state }: DetailHeaderProps) {
  const { surfaceProps } = useHistoryMotion()

  const {
    currentResume,
    latestVersion,
    latestEntry,
    versionTotal,
    versionSummaryReady,
    versionsError,
    currentResumeLoading,
    currentResumeError,
    restoreVersion,
    deleteVersion,
  } = useHistory()

  const [restoreTarget, setRestoreTarget] = useState<RestoreSelection | null>(
    null,
  )

  const [deletion, setDeletion] = useState<number | null>(null)
  const [withCurrent, setWithCurrent] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const { selectedEntry, selectedVersion } = state
  const compareRef = useRef<HTMLButtonElement>(null)
  const restoreRef = useRef<HTMLButtonElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)

  const handleConfirmRestore = async (strategy: RestoreStrategy) => {
    if (!restoreTarget) return

    if (await restoreVersion(restoreTarget, strategy)) setRestoreTarget(null)
  }

  useEffect(() => {
    setDeletion(null)
    setRestoreTarget(null)
  }, [selectedEntry])

  const handleConfirmDelete = async () => {
    if (
      selectedVersion &&
      deletion === selectedVersion.id &&
      (await deleteVersion(selectedVersion))
    )
      setDeletion(null)
  }

  if (selectedEntry === 'current' && currentResume) {
    const { synced, latestVersionNo } = getCurrentSyncState(
      currentResume,
      latestVersion,
    )

    return (
      <>
        <CurrentOverview />
        <div className='history-current-name'>
          <h2>当前版本</h2>
          <svg
            viewBox='0 0 200 17'
            preserveAspectRatio='none'
            aria-hidden='true'
          >
            <path
              d='M3 14 Q86 -1 196 7'
              stroke='currentColor'
              pathLength={1}
              strokeWidth='5'
              strokeLinecap='round'
              fill='none'
            />
          </svg>
        </div>
        {currentResume.description && (
          <p className='history-description'>{currentResume.description}</p>
        )}
        {!versionSummaryReady ? (
          versionsError ? (
            <p className='history-description'>版本状态暂不可用</p>
          ) : (
            <Skeleton className='mt-4 h-5 w-40' />
          )
        ) : versionTotal === 0 ? (
          <p className='history-description'>保存后可以对比改动或恢复</p>
        ) : !latestVersionNo ? (
          <p className='history-description'>版本状态暂不可用</p>
        ) : latestVersion?.content_hash && !synced ? (
          <p className='history-description'>当前有未存档的修改</p>
        ) : null}
        <div className='history-actions'>
          {versionSummaryReady && versionTotal === 0 && (
            <SaveHistoryButton activeResumeId={currentResume.resumeId} />
          )}
          {latestEntry && synced ? (
            <Button onClick={() => state.selectEntry(latestEntry.id)}>
              查看 V{latestEntry.version_no}
            </Button>
          ) : (
            latestEntry && (
              <Button
                variant='outline'
                ref={compareRef}
                onClick={() => setCompareOpen(true)}
              >
                <GitCompare data-icon='inline-start' />与 V
                {latestEntry.version_no} 对比
              </Button>
            )
          )}
        </div>
        {latestEntry && (
          <DeferredCompare
            open={compareOpen}
            onClose={() => setCompareOpen(false)}
          >
            {(Dialog) => (
              <Dialog
                withCurrent
                open={compareOpen}
                onOpenChange={setCompareOpen}
                selectedVersion={latestEntry}
                returnFocusTo={compareRef.current}
              />
            )}
          </DeferredCompare>
        )}
      </>
    )
  }

  if (!selectedVersion) return null

  const sourceMeta = SOURCE_META[selectedVersion.source_type]
  const canCompare = (versionTotal ?? 0) >= 2 || Boolean(currentResume)

  const title =
    selectedVersion.version_name?.trim() ||
    `第 ${selectedVersion.version_no} 版`

  const showNumber = Boolean(selectedVersion.version_name?.trim())

  return (
    <>
      <div className='history-stamp'>
        {showNumber && <strong>V{selectedVersion.version_no}</strong>}
        <span>{sourceMeta.label}</span>
        <time dateTime={selectedVersion.created_at}>
          {formatDateTime(selectedVersion.created_at)}
        </time>
      </div>
      <div className='history-name' data-long={title.length > 14 || undefined}>
        <h2 title={title}>{title}</h2>
        <EditVersion version={selectedVersion} />
      </div>
      <HistoryVersionOverview version={selectedVersion} />
      <div className='history-actions'>
        <Button
          ref={compareRef}
          disabled={!canCompare}
          onClick={() => {
            setWithCurrent(Boolean(currentResume))
            setCompareOpen(true)
          }}
        >
          <GitCompare data-icon='inline-start' />
          {currentResume ? '与当前版本对比' : '对比版本'}
        </Button>
        <Button
          ref={restoreRef}
          variant='outline'
          disabled={
            !currentResume ||
            currentResumeLoading ||
            Boolean(currentResumeError)
          }
          onClick={() => {
            if (!currentResume) return

            setRestoreTarget({
              resumeId: currentResume.resumeId,
              versionId: selectedVersion.id,
              targetNo: selectedVersion.version_no,
              targetRevision: selectedVersion.updated_at,
              revision: currentResume.updatedAt,
              operationId: crypto.randomUUID(),
            })
          }}
        >
          <RotateCcw data-icon='inline-start' />
          恢复此版本
        </Button>
        <DropdownMenu key={`menu-${selectedVersion.id}`}>
          <DropdownMenuTrigger asChild>
            <Button
              ref={moreRef}
              variant='ghost'
              size='icon-sm'
              className='max-md:size-9'
              aria-label='更多版本操作'
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            {...surfaceProps}
            className={`${surfaceProps.className} history-popup-motion`}
            align='end'
          >
            <DropdownMenuItem
              disabled={(versionTotal ?? 0) < 2}
              onClick={() => {
                setWithCurrent(false)
                setCompareOpen(true)
              }}
            >
              <GitCompare />
              与其他版本对比
            </DropdownMenuItem>
            <DropdownMenuItem
              variant='destructive'
              onClick={() => setDeletion(selectedVersion.id)}
            >
              <Trash2 />
              删除版本
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <DeferredCompare open={compareOpen} onClose={() => setCompareOpen(false)}>
        {(Dialog) => (
          <Dialog
            open={compareOpen}
            onOpenChange={setCompareOpen}
            selectedVersion={selectedVersion}
            withCurrent={withCurrent}
            returnFocusTo={
              withCurrent || !currentResume
                ? compareRef.current
                : moreRef.current
            }
          />
        )}
      </DeferredCompare>
      <HistoryDialogs
        returnFocusTo={deletion ? moreRef.current : restoreRef.current}
        restoreTargetId={restoreTarget?.versionId ?? null}
        deleteTargetId={deletion}
        onCloseRestore={() => setRestoreTarget(null)}
        onConfirmRestore={handleConfirmRestore}
        onCloseDelete={() => setDeletion(null)}
        onConfirmDelete={handleConfirmDelete}
      />
    </>
  )
}
