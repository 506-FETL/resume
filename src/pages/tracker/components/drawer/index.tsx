import { memo, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ChevronsLeftRight,
  ChevronsRightLeft,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
} from '@/components/ui/drawer'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { TRACKER_SEARCH_INPUT_ID } from '../../const'
import { FocusButton } from '../focus-button'
import { DrawerActionMenu } from './action-menu'
import { DrawerConfirmation } from './confirmation'
import { DrawerEditForm } from './deferred-sections'
import { DetailHeader } from './detail-header'
import { DetailTabs } from './detail-tabs'
import { DrawerHeaderContent } from './header-content'
import JobDetailContent from './job-detail-content'
import { StageMenu } from './stage-menu'
import { useJobDrawer } from './use-job-drawer'

interface JobDrawerProps {
  opener?: HTMLElement | null
  embedded?: 'board' | 'list'
  expanded?: boolean
  onToggleExpand?: () => void
}

function JobDrawer({
  opener,
  embedded,
  expanded,
  onToggleExpand,
}: JobDrawerProps) {
  const model = useJobDrawer(embedded)

  const {
    selectedJob,
    drawerOpen,
    isMobile,
    reduce,
    isEditing,
    setIsEditing,
    confirmKind,
    confirmOpen,
    setConfirmOpen,
    confirmTriggerRef,
    closeButtonRef,
    drawerTriggerRef,
    setCloseButtonRef,
    handleOpenChange,
    handleSaved,
    handleProgressChange,
    openConfirmation,
    handleStageJump,
    handleStepBack,
    handleReject,
    handleDelete,
    handleArchive,
  } = model

  if (!selectedJob)
    return embedded ? null : (
      <Drawer
        open={false}
        onOpenChange={handleOpenChange}
        swipeDirection={isMobile ? 'down' : 'right'}
        showSwipeHandle={isMobile}
      />
    )

  const actionMenu = (
    <DrawerActionMenu
      selectedJob={selectedJob}
      includeEdit={isMobile}
      board={embedded === 'board'}
      setIsEditing={setIsEditing}
      handleStepBack={handleStepBack}
      openConfirmation={openConfirmation}
      handleArchive={handleArchive}
    />
  )

  const stageMenu = (
    <StageMenu
      job={selectedJob}
      board={embedded === 'board'}
      onChange={handleStageJump}
      className={isMobile ? 'flex-1' : 'ml-2'}
    />
  )

  const body = isEditing ? (
    <section className='mx-auto flex max-w-2xl flex-col gap-4'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='text-lg font-semibold'>编辑职位信息</h3>
        <Button
          autoFocus
          variant='ghost'
          size='sm'
          onClick={() => setIsEditing(false)}
        >
          <ArrowLeft className='size-4' />
          返回
        </Button>
      </div>
      <JobDetailContent key={selectedJob.id} field='jd_text'>
        {() => (
          <DrawerEditForm
            onSaved={handleSaved}
            onCancel={() => setIsEditing(false)}
          />
        )}
      </JobDetailContent>
    </section>
  ) : (
    <DetailTabs key={selectedJob.id} job={selectedJob} model={model} />
  )

  const confirmation = (
    <DrawerConfirmation
      selectedJob={selectedJob}
      reduce={reduce}
      confirmKind={confirmKind}
      confirmOpen={confirmOpen}
      setConfirmOpen={setConfirmOpen}
      confirmTriggerRef={confirmTriggerRef}
      closeButtonRef={closeButtonRef}
      handleProgressChange={handleProgressChange}
      handleReject={handleReject}
      handleDelete={handleDelete}
    />
  )

  if (embedded) {
    const inset = 'px-4 @min-[26rem]/detail:px-7'
    const ExpandIcon = expanded ? ChevronsRightLeft : ChevronsLeftRight

    const actions = (
      <>
        {actionMenu}
        <Button
          ref={closeButtonRef}
          variant='ghost'
          size='icon-sm'
          aria-label='关闭详情'
          onClick={() => handleOpenChange(false)}
        >
          <X className='size-[17px]' />
        </Button>
      </>
    )

    return (
      <>
        <section
          key={selectedJob.id}
          aria-label='职位详情'
          className='@container/detail flex h-full min-h-0 w-full min-w-0 flex-col bg-background'
          onKeyDown={(event) => {
            if (
              event.key !== 'Escape' ||
              event.defaultPrevented ||
              event.nativeEvent.isComposing ||
              !event.currentTarget.contains(event.target as Node)
            )
              return

            event.preventDefault()
            event.stopPropagation()

            if (isEditing) setIsEditing(false)
            else if (expanded && onToggleExpand) onToggleExpand()
            else handleOpenChange(false)
          }}
        >
          {embedded === 'board' && !isEditing && (
            <header
              className={cn(
                'flex h-[62px] shrink-0 items-center gap-2 bg-background pt-1',
                inset,
              )}
            >
              <h2 className='mr-auto text-[15px] font-semibold'>职位详情</h2>
              {onToggleExpand && (
                <>
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={expanded ? '收窄详情' : '展开详情'}
                    aria-pressed={expanded}
                    onClick={onToggleExpand}
                  >
                    <ExpandIcon className='size-[17px] text-muted-foreground' />
                  </Button>
                  <span aria-hidden className='h-5 border-r' />
                </>
              )}
              {actions}
            </header>
          )}
          <div
            data-slot='detail-content'
            className={cn(
              'scrollbar-thin-subtle min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain pb-9',
              inset,
              (embedded === 'list' || isEditing) && 'pt-6',
              embedded === 'list' &&
                '@min-[43rem]/detail:px-12 @min-[54rem]/detail:px-16',
            )}
          >
            {!isEditing && (
              <DetailHeader
                job={selectedJob}
                board={embedded === 'board'}
                actions={actions}
                stageMenu={stageMenu}
                setIsEditing={setIsEditing}
              />
            )}
            {body}
          </div>
        </section>
        {confirmation}
      </>
    )
  }

  return (
    <>
      <Drawer
        open={drawerOpen}
        onOpenChange={handleOpenChange}
        swipeDirection={isMobile ? 'down' : 'right'}
        showSwipeHandle={isMobile}
      >
        <DrawerContent
          initialFocus={closeButtonRef}
          finalFocus={() =>
            opener?.isConnected
              ? opener
              : drawerTriggerRef.current?.isConnected
                ? drawerTriggerRef.current
                : document.getElementById(TRACKER_SEARCH_INPUT_ID)
          }
          className='flex min-h-0 flex-col gap-0 overflow-clip p-0'
          style={
            {
              '--drawer-content-height': 'calc(100dvh - 1rem)',
              '--drawer-content-max-height': isMobile
                ? 'calc(100dvh - 1rem)'
                : 'none',
              ...(!isMobile && {
                '--drawer-content-width':
                  'min(calc(100vw - 2rem), clamp(48rem, 62vw, 56rem))',
              }),
            } as CSSProperties
          }
        >
          <DrawerHeader
            className={cn(
              'shrink-0 text-left',
              isMobile ? 'px-4 py-2' : 'px-5 py-4 lg:px-6',
            )}
          >
            <DrawerHeaderContent
              selectedJob={selectedJob}
              actionMenu={actionMenu}
              stageMenu={stageMenu}
              isMobile={isMobile}
              isEditing={isEditing}
              setIsEditing={setIsEditing}
              setCloseButtonRef={setCloseButtonRef}
              handleOpenChange={handleOpenChange}
            />
            <DrawerDescription className='sr-only'>
              {selectedJob.company}
            </DrawerDescription>
          </DrawerHeader>
          <Separator />
          <div className='scrollbar-thin-subtle @container/detail min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 md:px-6'>
            {body}
          </div>
          {isMobile && !isEditing && (
            <div className='flex shrink-0 items-center gap-2 border-t bg-popover px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]'>
              <FocusButton job={selectedJob} />
              {actionMenu}
              {stageMenu}
            </div>
          )}
        </DrawerContent>
      </Drawer>
      {confirmation}
    </>
  )
}

export default memo(JobDrawer)
