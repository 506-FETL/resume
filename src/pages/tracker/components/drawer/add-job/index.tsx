import type { ViewMode } from '@/features/tracker/types'
import { DesktopForm } from './desktop-form'
import { FirstEntry } from '../../first-entry'
import { restoreDialogFocus } from '@/lib/dialog-focus'
import { useAddJob } from './use-add-job'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Spinner } from '@/components/ui/spinner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'
import { APPLICATION_STATUS_CONFIG } from '../../../const'
import useTrackerStore from '../../../store'
import { openTrackerTarget } from '../../../store/open-target'
import { AddJobForm } from './add-job-form'
import { AddJobStageSection } from './add-job-stage-section'

export default function AddJobDrawer({
  opener,
  inline = false,
  embedded,
  quick,
}: {
  opener?: HTMLElement | null
  inline?: boolean
  embedded?: ViewMode
  quick?: ViewMode
}) {
  const model = useAddJob(inline, Boolean(embedded))

  const {
    addDrawerOpen,
    closeAddDrawer,
    isMobile,
    formData,
    submitting,
    pendingTerminal,
    setPendingTerminal,
    duplicateId,
    setDuplicateId,
    extracting,
    extractError,
    createButtonRef,
    handleChange,
    extract,
    handleResumeChange,
    handleCompanyChange,
    submitJob,
    handleSubmit,
    handleCancel,
    handleOpenChange,
  } = model

  const fields = (
    <AddJobForm
      formData={formData}
      onChange={handleChange}
      onCompanyChange={handleCompanyChange}
      inline={inline}
      extractAction={
        <div className='space-y-2'>
          <p className='text-xs leading-5 text-muted-foreground'>
            提取时会将职位描述发送到在线识别服务。
          </p>
          <Button
            type='button'
            variant='outline'
            disabled={submitting || extracting || !formData.jd_text.trim()}
            onClick={extract}
          >
            {extracting && <Spinner data-icon='inline-start' />}
            {extracting ? '正在提取…' : '提取职位信息'}
          </Button>
          {extractError && (
            <p role='alert' className='text-sm text-destructive'>
              {extractError}
            </p>
          )}
        </div>
      }
    >
      <AddJobStageSection
        formData={formData}
        onChange={handleChange}
        onResumeChange={handleResumeChange}
      />
    </AddJobForm>
  )

  const actions = (
    <>
      {!inline && (
        <Button
          variant='outline'
          className={cn(isMobile && 'h-11 w-full')}
          onClick={handleCancel}
          disabled={submitting}
        >
          取消
        </Button>
      )}
      <Button
        ref={createButtonRef}
        className={cn((isMobile || inline) && 'h-11 w-full')}
        onClick={() => handleSubmit()}
        disabled={submitting || extracting}
      >
        {submitting && <Spinner data-icon='inline-start' />}
        {submitting ? '正在添加…' : '添加职位'}
      </Button>
    </>
  )

  return (
    <>
      {embedded && !isMobile ? (
        <DesktopForm model={model} view={embedded} quick={quick} />
      ) : inline ? (
        <FirstEntry>
          {fields}
          {actions}
        </FirstEntry>
      ) : isMobile ? (
        <Drawer
          open={addDrawerOpen}
          onOpenChange={handleOpenChange}
          showSwipeHandle
        >
          <DrawerContent
            finalFocus={
              opener
                ? () => (opener.isConnected ? opener : undefined)
                : undefined
            }
            className='max-h-[calc(100dvh-1rem)] overflow-clip'
          >
            <DrawerHeader>
              <DrawerTitle>新增职位</DrawerTitle>
              <DrawerDescription className='sr-only'>
                填写职位和公司信息。
              </DrawerDescription>
            </DrawerHeader>
            <div className='min-h-0 flex-1 scroll-py-4 overflow-y-auto px-4 py-5'>
              {fields}
            </div>
            <DrawerFooter className='grid grid-cols-2 gap-3 border-t bg-background pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]'>
              {actions}
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      ) : (
        <Dialog open={addDrawerOpen} onOpenChange={handleOpenChange}>
          <DialogContent
            onCloseAutoFocus={(event) => restoreDialogFocus(event, opener)}
            className='max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg'
          >
            <DialogHeader>
              <DialogTitle>新增职位</DialogTitle>
              <DialogDescription className='sr-only'>
                填写职位和公司信息。
              </DialogDescription>
            </DialogHeader>
            <div className='-mx-1 min-h-0 overflow-y-auto px-1'>{fields}</div>
            <DialogFooter>{actions}</DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      <AlertDialog open={pendingTerminal} onOpenChange={setPendingTerminal}>
        <AlertDialogContent
          size='sm'
          onCloseAutoFocus={(event) => {
            event.preventDefault()

            if (
              (inline || useTrackerStore.getState().addDrawerOpen) &&
              !createButtonRef.current?.disabled
            )
              createButtonRef.current?.focus({ preventScroll: true })
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>确认添加职位？</AlertDialogTitle>
            <AlertDialogDescription>
              「{formData.company} · {formData.position}」会进入
              <span className='whitespace-nowrap'>
                「{APPLICATION_STATUS_CONFIG[formData.status].label}
                」阶段。
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setPendingTerminal(false)
                submitJob()
              }}
            >
              确认添加
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={duplicateId !== null}
        onOpenChange={(open) => {
          if (!open) setDuplicateId(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>这个职位已有记录</AlertDialogTitle>
            <AlertDialogDescription>
              公司、职位和招聘批次都相同。继续添加会保留两条记录。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>返回修改</AlertDialogCancel>
            <Button
              variant='outline'
              onClick={() => {
                const id = duplicateId

                setDuplicateId(null)
                closeAddDrawer()

                if (id) openTrackerTarget(id)
              }}
            >
              查看已有职位
            </Button>
            <AlertDialogAction
              onClick={() => {
                setDuplicateId(null)

                if (
                  formData.status === 'offer' ||
                  formData.status === 'rejected'
                )
                  setPendingTerminal(true)
                else submitJob()
              }}
            >
              仍要添加
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
