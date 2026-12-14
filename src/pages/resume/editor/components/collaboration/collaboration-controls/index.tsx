import { Spinner } from '@/components/ui/spinner'
import type { ReactNode } from 'react'
import {
  Clock,
  Cloud,
  HardDrive,
  Link2,
  Radio,
  Save,
  Share2,
} from 'lucide-react'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import {
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { isOfflineResumeId } from '@/lib/offline-resume-manager'
import { cn } from '@/lib/utils'
import useShareStore from '@/store/share'
import { useCurrentResumeStore } from '@/store/resume'
import useResumeStore from '@/store/resume/form'
import { formatTime } from '@/utils/date'
import { useResumeDisplayName } from '../../../hooks/use-resume-display-name'
import { useCollaborationPanel } from '../context'

interface CollaborationControlsProps {
  /** 侧栏形态：不使用 Drawer 原语，改用普通元素 */
  plain?: boolean
  actions?: ReactNode
  headingAction?: ReactNode
}

export function CollaborationControls({
  plain = false,
  actions,
  headingAction,
}: CollaborationControlsProps = {}) {
  const {
    isMobile,
    isSyncing,
    pendingChanges,
    lastSyncTime,
    onManualSync,
    openCollaborationDialog,
    isSharing,
    isCollabConnecting,
    collaborationConnectionLabel,
    collabDisabledReason,
    participantCount,
  } = useCollaborationPanel()

  const resumeId = useCurrentResumeStore((state) => state.resumeId)
  const resumeName = useResumeDisplayName()
  const syncError = useResumeStore((state) => state.syncError)
  const openQuickDialog = useShareStore((state) => state.openDialog)
  const isOffline = Boolean(resumeId) && isOfflineResumeId(resumeId!)
  const canShare = Boolean(resumeId) && !isOffline

  const shareDisabledReason = !resumeId
    ? '当前未选择简历'
    : isOffline
      ? '同步到云端后即可分享'
      : undefined

  const HeaderTag = plain ? 'div' : DrawerHeader
  const TitleTag = plain ? 'h2' : DrawerTitle

  const syncStatusKey = isSyncing
    ? 'syncing'
    : syncError
      ? 'error'
      : pendingChanges
        ? 'pending'
        : lastSyncTime
          ? 'saved'
          : 'idle'

  const body = (
    <div
      className={cn(
        'text-sm text-muted-foreground flex flex-wrap items-center gap-2',
        isMobile && 'justify-between gap-1',
      )}
    >
      {isMobile && actions}
      <div
        className={cn(
          'flex flex-wrap items-center gap-2',
          isMobile && 'justify-center gap-1',
        )}
      >
        <Button
          size={isMobile && !syncError ? 'icon' : 'sm'}
          variant={syncError ? 'outline' : 'ghost'}
          onClick={onManualSync}
          disabled={isSyncing || !pendingChanges}
          aria-label={syncError ? '重试保存' : '手动保存'}
        >
          <Save className='size-4' />
          {syncError ? '重试' : !isMobile && '手动保存'}
        </Button>
        {(!isMobile || !isOffline) && (
          <>
            <Button
              size={isMobile ? 'icon' : 'sm'}
              variant={isSharing ? 'default' : 'outline'}
              onClick={openCollaborationDialog}
              disabled={Boolean(collabDisabledReason) || isCollabConnecting}
              aria-description={collabDisabledReason ?? undefined}
              aria-label={
                collaborationConnectionLabel ??
                (isSharing ? '协作中' : '开启协作')
              }
              className={cn(
                'transition-colors',
                isSharing &&
                  !isCollabConnecting &&
                  'bg-emerald-500 text-white hover:bg-emerald-600 shadow-sm',
              )}
            >
              {isCollabConnecting ? (
                <Spinner className='size-4' />
              ) : isSharing ? (
                <Radio className='size-4' />
              ) : (
                <Share2 className='size-4' />
              )}
              {!isMobile &&
                (collaborationConnectionLabel ??
                  (isSharing ? '协作中' : '开启协作'))}
            </Button>
            <Button
              size={isMobile ? 'icon' : 'sm'}
              variant='outline'
              onClick={() => resumeId && openQuickDialog(resumeId, resumeName)}
              disabled={!canShare}
              aria-label='分享简历'
              aria-description={shareDisabledReason}
            >
              <Link2 className='size-4' />
              {!isMobile && '分享'}
            </Button>
          </>
        )}
      </div>
      {!isMobile && actions}
      {isSharing && (
        <span className='text-xs font-medium text-emerald-600 dark:text-emerald-400'>
          协作人数
          {participantCount}
        </span>
      )}
    </div>
  )

  return (
    <HeaderTag
      className={cn(
        'relative gap-3',
        plain
          ? 'flex flex-col p-4'
          : 'gap-2 pt-3 group-data-[swipe-axis=y]/drawer-popup:text-left',
      )}
    >
      <div className='flex min-w-0 items-center gap-3'>
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          <TitleTag className='flex min-w-0 items-center gap-2 font-semibold'>
            {isOffline ? (
              <HardDrive
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
            ) : (
              <Cloud
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
            )}
            <span className='truncate'>{resumeName}</span>
          </TitleTag>
          <span role='status' aria-live='polite' className='shrink-0'>
            <AnimatedContent
              as='span'
              animationKey={syncStatusKey}
              className='block'
            >
              {renderSyncStatus({
                isOffline,
                isSyncing,
                syncError,
                pendingChanges,
                lastSyncTime,
              })}
            </AnimatedContent>
          </span>
        </div>
        {headingAction && (
          <div className='ml-auto shrink-0'>{headingAction}</div>
        )}
      </div>
      {!plain && (
        <DrawerDescription className='sr-only'>
          切换栏目编辑简历，或逐项查看检查结果。
        </DrawerDescription>
      )}
      {body}
    </HeaderTag>
  )
}

function renderSyncStatus({
  isOffline,
  isSyncing,
  syncError,
  pendingChanges,
  lastSyncTime,
}: {
  isOffline: boolean
  isSyncing: boolean
  syncError: string | null
  pendingChanges: boolean
  lastSyncTime: number | null
}) {
  if (isSyncing) {
    return (
      <span className='flex items-center gap-2 text-sm text-muted-foreground font-normal'>
        <Spinner />
        {isOffline ? '正在保存到本地' : '正在同步'}
      </span>
    )
  }

  if (syncError) {
    return (
      <span className='inline-block max-h-16 overflow-y-auto text-xs break-all text-destructive font-normal'>
        本次修改仍在编辑器中，保存失败。{syncError}
      </span>
    )
  }

  if (pendingChanges) {
    return (
      <span className='flex items-center gap-2 text-sm text-amber-600 font-normal dark:text-amber-400'>
        <Clock className='size-4' />
        有未保存的更改
      </span>
    )
  }

  if (lastSyncTime) {
    return (
      <span className='text-xs text-muted-foreground font-normal'>
        {isOffline ? '已保存到本地' : '已同步到云端'} ·{' '}
        {formatTime(lastSyncTime)}
      </span>
    )
  }

  return (
    <span className='text-xs text-muted-foreground'>
      {isOffline ? '仅保存在此浏览器' : '云端简历'}
    </span>
  )
}
