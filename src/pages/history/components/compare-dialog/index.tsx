import type { ComparisonChoice, VersionOption } from './use-comparison'
import { ArrowRightLeft, CheckCheck, RefreshCcw, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useMemo, useState } from 'react'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { staggerDelay } from '@/lib/motion'
import { cn } from '@/lib/utils'
import FieldChange from './field-change'
import { useHistoryDialogMotion } from '../../hooks/use-history-dialog-motion'
import useHistoryStore from '../../store'
import { useComparison, useDefaultBase } from './use-comparison'
import VersionPicker from './version-picker'
import { versionName, versionOptions } from './version-options'

interface CompareDialogProps {
  open: boolean
  onOpenChange: (next: boolean) => void
  withCurrent?: boolean
  selectedVersion: VersionOption
  returnFocusTo: HTMLElement | null
}

export default function CompareDialog({
  open,
  onOpenChange,
  selectedVersion,
  withCurrent = false,
  returnFocusTo,
}: CompareDialogProps) {
  const dialogMotion = useHistoryDialogMotion()
  const [chosenBase, setChosenBase] = useState<ComparisonChoice>()
  const [chosenTarget, setChosenTarget] = useState<ComparisonChoice>()
  const resumeId = useHistoryStore((s) => s.resumeId)
  const versionTotal = useHistoryStore((s) => s.versionTotal)

  const defaultBase = useDefaultBase(
    !withCurrent && open && !chosenBase,
    selectedVersion,
  )

  const other = withCurrent ? 'current' : defaultBase.choice

  // 优先比较相邻存档。第一版没有前一版，放在当前内容或更晚的存档之前。
  const selectedFirst =
    other === 'current' ||
    (other && other.version_no > selectedVersion.version_no)

  const base = chosenBase ?? (selectedFirst ? selectedVersion : other)

  const target =
    chosenTarget ?? (selectedFirst && other ? other : selectedVersion)

  const comparison = useComparison(open, base, target)
  const { diffs, changed } = comparison
  const failed = (defaultBase.error && !chosenBase) || comparison.failed
  const loading = !failed && comparison.loading

  const pages = useMemo(
    () => versionOptions(resumeId!, versionTotal),
    [resumeId, versionTotal],
  )

  const requestKey = [
    typeof base === 'object' ? base.id : base,
    typeof target === 'object' ? target.id : target,
  ].join(':')

  useLayoutEffect(() => {
    if (open) {
      setChosenBase(undefined)
      setChosenTarget(undefined)
    }
  }, [open, selectedVersion])

  const resultState = loading
    ? 'loading'
    : failed
      ? 'error'
      : changed === 0
        ? 'empty'
        : `diff:${requestKey}`

  return (
    <ResponsiveDialog
      returnFocusTo={returnFocusTo}
      open={open}
      onOpenChange={onOpenChange}
      contentClassName={cn(
        dialogMotion.contentClassName,
        'sm:max-w-[44rem] data-[swipe-axis=y]:[--drawer-content-height:auto] data-[swipe-axis=y]:[--drawer-content-max-height:88dvh]',
      )}
      overlayClassName={dialogMotion.overlayClassName}
    >
      <style>{dialogMotion.styles}</style>
      <ResponsiveDialogContent className='min-h-0 flex-auto sm:max-h-[82vh]'>
        <ResponsiveDialogHeader className='shrink-0 gap-4 border-b px-4 py-4 sm:px-6 sm:py-5 text-left'>
          <div className='flex items-center justify-between gap-2'>
            <div className='flex min-w-0 items-center gap-3'>
              <ResponsiveDialogTitle className='text-base font-semibold'>
                版本对比
              </ResponsiveDialogTitle>
              <div
                className='flex items-center border-l pl-3 text-xs text-muted-foreground'
                aria-live='polite'
              >
                <AnimatePresence mode='wait' initial={false}>
                  <motion.span
                    key={loading ? 'loading' : failed ? 'error' : changed}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{
                      opacity: 0,
                      transition: dialogMotion.exitTransition,
                    }}
                    transition={dialogMotion.enterTransition}
                  >
                    {loading ? (
                      <Skeleton className='h-3 w-20' />
                    ) : failed ? (
                      '加载失败'
                    ) : changed > 0 ? (
                      `${changed} 处改动`
                    ) : (
                      '0 处改动'
                    )}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>
            <Button
              variant='ghost'
              size='icon'
              className='md:hidden'
              aria-label='关闭版本对比'
              onClick={() => onOpenChange(false)}
            >
              <X />
            </Button>
          </div>
          <ResponsiveDialogDescription className='sr-only'>
            按所选顺序显示各字段的原值和新值。交换版本只改变对比方向。
          </ResponsiveDialogDescription>
          <div className='grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-3'>
            <VersionPicker
              value={base}
              onChange={setChosenBase}
              ariaLabel='对比基准版本'
              pages={pages}
            />
            <Button
              variant='ghost'
              size='icon'
              title='交换对比方向'
              aria-label='交换对比方向'
              className='size-9 text-muted-foreground'
              disabled={
                !base ||
                (base === 'current'
                  ? target === 'current'
                  : target !== 'current' && base.id === target.id)
              }
              onClick={() => {
                if (!base) return

                setChosenBase(target)
                setChosenTarget(base)
              }}
            >
              <ArrowRightLeft aria-hidden />
            </Button>
            <VersionPicker
              value={target}
              onChange={setChosenTarget}
              ariaLabel='对比目标版本'
              pages={pages}
            />
          </div>
        </ResponsiveDialogHeader>

        <div
          className='scrollbar-thin-subtle min-h-0 flex-auto overflow-y-auto overscroll-contain select-text'
          aria-busy={loading}
        >
          <AnimatePresence mode='wait' initial={false}>
            <PresenceDiv
              key={resultState}
              initial={{ opacity: 0, y: dialogMotion.reduceMotion ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{
                opacity: 0,
                y: dialogMotion.reduceMotion ? 0 : -4,
                transition: dialogMotion.exitTransition,
              }}
              transition={dialogMotion.enterTransition}
              className='flex min-w-0 flex-col divide-y px-4 sm:px-6'
            >
              {loading ? (
                <div
                  role='status'
                  aria-label='正在加载版本内容'
                  className='flex flex-col gap-4 py-5'
                >
                  {[0, 1].map((index) => (
                    <div key={index} className='flex flex-col gap-3'>
                      <Skeleton
                        className={cn(
                          'h-4 w-24',
                          dialogMotion.reduceMotion && 'animate-none',
                        )}
                      />
                      <Skeleton
                        className={cn(
                          'h-20 w-full',
                          dialogMotion.reduceMotion && 'animate-none',
                        )}
                      />
                    </div>
                  ))}
                </div>
              ) : failed ? (
                <div className='flex min-h-48 flex-col items-center justify-center gap-3 text-center'>
                  <p className='text-sm text-muted-foreground'>
                    暂时无法读取版本内容，请重试。
                  </p>
                  <Button
                    variant='outline'
                    size='sm'
                    onClick={() => {
                      defaultBase.retry()
                      comparison.retry()
                    }}
                  >
                    <RefreshCcw data-icon='inline-start' />
                    重新加载
                  </Button>
                </div>
              ) : changed === 0 ? (
                <div className='flex min-h-48 flex-col items-center justify-center gap-3 text-center'>
                  <CheckCheck className='size-6 text-muted-foreground' />
                  <p className='text-sm text-muted-foreground'>
                    两版简历的正文内容相同
                  </p>
                </div>
              ) : (
                diffs.map((section, index) => (
                  <PresenceDiv
                    key={section.sectionKey}
                    initial={{
                      opacity: 0,
                      y: dialogMotion.reduceMotion ? 0 : 8,
                    }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      ...dialogMotion.enterTransition,
                      delay: dialogMotion.reduceMotion
                        ? 0
                        : staggerDelay(Math.min(index, 5)),
                    }}
                    className='min-w-0 divide-y'
                  >
                    {section.fields.map((field) => (
                      <FieldChange
                        key={field.key}
                        field={field}
                        single={changed === 1}
                        section={section.sectionLabel}
                        from={base ? versionName(base) : ''}
                        to={versionName(target)}
                      />
                    ))}
                  </PresenceDiv>
                ))
              )}
            </PresenceDiv>
          </AnimatePresence>
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

export { CompareDialog }
