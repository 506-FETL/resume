import { memo, type CSSProperties } from 'react'
import { ChevronsLeftRight, ChevronsRightLeft, X } from 'lucide-react'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { TRACKER_PANEL_INSET } from '@/flows/tracker/layout'
import { TRACKER_SEARCH_INPUT_ID } from '../../const'
import { FocusButton } from '../focus-button'
import { DrawerActionMenu } from './action-menu'
import { DrawerConfirmation } from './confirmation'
import { DrawerEditForm } from './deferred-sections'
import { DetailHeader } from './detail-header'
import { EditPlaceholder } from './edit-placeholder'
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
    startEditing,
    deleteTarget,
    confirmKind,
    confirmOpen,
    setConfirmOpen,
    confirmTriggerRef,
    closeButtonRef,
    drawerTriggerRef,
    setCloseButtonRef,
    handleOpenChange,
    finishEditing,
    handleProgressChange,
    openConfirmation,
    handleStageJump,
    handleStepBack,
    handleReject,
    handleDelete,
    handleArchive,
  } = model

  if (!selectedJob) return null

  // Radix Select 退出时可能将点击重定向到 body，保留底层抽屉。
  const keepWhileDialogOpen = (event: Event) => {
    if (
      document.querySelector(
        '[data-slot="dialog-content"], [role="alertdialog"]',
      )
    )
      event.preventDefault()
  }

  const actionMenu = (
    <DrawerActionMenu
      selectedJob={selectedJob}
      includeEdit={isMobile}
      board={embedded === 'board'}
      startEditing={startEditing}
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
      className={isMobile ? 'flex-1' : undefined}
    />
  )

  const boardPanel = embedded === 'board' && !expanded

  const body = isEditing ? (
    <JobDetailContent
      key={selectedJob.id}
      field='jd_text'
      renderPending={(retry) => (
        <EditPlaceholder embedded={embedded} onCancel={finishEditing}>
          {retry}
        </EditPlaceholder>
      )}
    >
      {() => <DrawerEditForm embedded={embedded} onCancel={finishEditing} />}
    </JobDetailContent>
  ) : (
    <DetailTabs
      key={selectedJob.id}
      job={selectedJob}
      model={model}
      boardPanel={boardPanel}
    />
  )

  const confirmation = (
    <DrawerConfirmation
      selectedJob={deleteTarget ?? selectedJob}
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
    const ExpandIcon = expanded ? ChevronsRightLeft : ChevronsLeftRight

    const inset = cn(
      TRACKER_PANEL_INSET,
      boardPanel && '@min-[44rem]/workspace:pl-6 @min-[65rem]/workspace:pl-8',
    )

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

            if (isEditing) finishEditing()
            else if (expanded && onToggleExpand) onToggleExpand()
            else handleOpenChange(false)
          }}
        >
          {embedded === 'board' && !isEditing && (
            <header
              className={cn(
                'flex h-14 shrink-0 items-center gap-1 bg-background pb-5',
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
          {isEditing ? (
            body
          ) : (
            <div
              data-slot='detail-content'
              className={cn(
                'scrollbar-thin-subtle min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain pb-9',
                inset,
                '-mr-(--detail-gutter) pr-(--detail-gutter) [scrollbar-gutter:stable]',
              )}
            >
              <DetailHeader
                job={selectedJob}
                board={embedded === 'board'}
                actions={actions}
                stageMenu={stageMenu}
                startEditing={startEditing}
              />
              {body}
            </div>
          )}
        </section>
        {confirmation}
      </>
    )
  }

  return (
    <>
      <Drawer open={drawerOpen} onOpenChange={handleOpenChange}>
        <DrawerContent
          direction={isMobile ? 'down' : 'right'}
          showSwipeHandle={isMobile}
          onPointerDownOutside={keepWhileDialogOpen}
          onEscapeKeyDown={(event) => {
            keepWhileDialogOpen(event)

            if (event.defaultPrevented || !isEditing) return

            event.preventDefault()
            finishEditing()
          }}
          onOpenAutoFocus={(event) =>
            restoreDialogFocus(event, closeButtonRef.current)
          }
          onCloseAutoFocus={(event) =>
            restoreDialogFocus(
              event,
              opener?.isConnected
                ? opener
                : drawerTriggerRef.current?.isConnected
                  ? drawerTriggerRef.current
                  : document.getElementById(TRACKER_SEARCH_INPUT_ID),
            )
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
            {isEditing ? (
              <DrawerTitle tabIndex={-1} autoFocus>
                编辑职位
              </DrawerTitle>
            ) : (
              <DrawerHeaderContent
                selectedJob={selectedJob}
                actionMenu={actionMenu}
                stageMenu={stageMenu}
                isMobile={isMobile}
                startEditing={startEditing}
                setCloseButtonRef={setCloseButtonRef}
                handleOpenChange={handleOpenChange}
              />
            )}
            <DrawerDescription className='sr-only'>
              {selectedJob.company}
            </DrawerDescription>
          </DrawerHeader>
          <Separator />
          {isEditing ? (
            body
          ) : (
            <div className='scrollbar-thin-subtle @container/detail min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 md:px-6'>
              {body}
            </div>
          )}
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
