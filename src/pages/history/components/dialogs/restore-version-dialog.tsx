import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import { Spinner } from '@/components/ui/spinner'
import type {
  RestoreStrategy,
  ResumeHistoryVersionListItem,
} from '@/modules/resume/contracts/history'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  useHistoryDialogCloseReset,
  useHistoryDialogMotion,
} from '../../hooks/use-history-dialog-motion'
import { getVersionTitle } from '../../utils'

interface RestoreVersionDialogProps {
  returnFocusTo?: HTMLElement | null
  targetVersion: ResumeHistoryVersionListItem | null
  restoring: boolean
  restoreStrategy: RestoreStrategy | null
  onOpenChange: (open: boolean) => void
  onConfirm: (strategy: RestoreStrategy) => Promise<void>
}

export default function RestoreVersionDialog({
  returnFocusTo,
  targetVersion,
  restoring,
  restoreStrategy,
  onOpenChange,
  onConfirm,
}: RestoreVersionDialogProps) {
  // 「直接恢复」是不备份的不可逆操作，点一次先进入二次确认，再点才真正执行
  const [confirmingDirect, setConfirmingDirect] = useState(false)
  const [retainedTarget, setRetainedTarget] = useState(targetVersion)
  const dialogMotion = useHistoryDialogMotion()
  const resetConfirmation = useCallback(() => setConfirmingDirect(false), [])
  const confirmationRef = useRef<HTMLDivElement>(null)

  useHistoryDialogCloseReset(
    Boolean(targetVersion),
    resetConfirmation,
    confirmationRef,
  )

  useLayoutEffect(() => {
    if (targetVersion) {
      if (retainedTarget?.id !== targetVersion.id) setConfirmingDirect(false)

      setRetainedTarget(targetVersion)
    }
  }, [targetVersion, retainedTarget?.id])

  const displayedTarget = targetVersion ?? retainedTarget
  const versionTitle = displayedTarget ? getVersionTitle(displayedTarget) : ''

  return (
    <AlertDialog
      open={Boolean(targetVersion)}
      onOpenChange={(open) => {
        if (!open && !restoring) {
          onOpenChange(open)
        }
      }}
    >
      <AlertDialogContent
        onCloseAutoFocus={(event) => restoreDialogFocus(event, returnFocusTo)}
        className={cn(
          dialogMotion.contentClassName,
          'max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto wrap-anywhere',
        )}
        overlayClassName={dialogMotion.overlayClassName}
      >
        <style>{dialogMotion.styles}</style>
        <AlertDialogHeader>
          <AlertDialogMedia className='bg-accent text-accent-foreground'>
            <RotateCcw />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {versionTitle ? `恢复到「${versionTitle}」？` : '恢复此版本？'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            恢复将覆盖当前内容，并新增一条恢复记录。
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AnimatePresence initial={false} mode='wait'>
          <PresenceDiv
            ref={confirmationRef}
            key={confirmingDirect ? 'direct-confirmation' : 'restore-options'}
            initial={{ opacity: 0, y: dialogMotion.reduceMotion ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{
              opacity: 0,
              y: dialogMotion.reduceMotion ? 0 : -4,
              transition: dialogMotion.exitTransition,
            }}
            transition={dialogMotion.enterTransition}
            className='flex min-w-0 flex-col gap-6'
          >
            {confirmingDirect && (
              <div className='flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-foreground'>
                <AlertTriangle className='mt-0.5 size-4 shrink-0 text-destructive' />
                <p>直接恢复不留备份，未保存的修改将无法恢复。</p>
              </div>
            )}

            <AlertDialogFooter>
              {confirmingDirect ? (
                <>
                  <Button
                    variant='outline'
                    disabled={restoring}
                    onClick={() => setConfirmingDirect(false)}
                  >
                    返回
                  </Button>
                  <Button
                    variant='destructive'
                    disabled={restoring}
                    onClick={() => onConfirm('without_backup')}
                  >
                    {restoring && restoreStrategy === 'without_backup' && (
                      <Spinner data-icon='inline-start' />
                    )}
                    {restoring && restoreStrategy === 'without_backup'
                      ? '正在恢复…'
                      : '仍要直接恢复'}
                  </Button>
                </>
              ) : (
                <>
                  <AlertDialogCancel disabled={restoring}>
                    取消
                  </AlertDialogCancel>
                  <Button
                    variant='outline'
                    disabled={restoring}
                    onClick={() => setConfirmingDirect(true)}
                  >
                    直接恢复
                  </Button>
                  <Button
                    disabled={restoring}
                    onClick={() => onConfirm('with_backup')}
                  >
                    {restoring && restoreStrategy === 'with_backup' && (
                      <Spinner data-icon='inline-start' />
                    )}
                    {restoring && restoreStrategy === 'with_backup'
                      ? '正在恢复…'
                      : '备份并恢复'}
                  </Button>
                </>
              )}
            </AlertDialogFooter>
          </PresenceDiv>
        </AnimatePresence>
      </AlertDialogContent>
    </AlertDialog>
  )
}
