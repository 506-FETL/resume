import { personalServiceNotice } from '@/modules/model/flows/personal-service-notice'
import { ArrowRight, FileText, RefreshCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ResponsiveDialog,
  ResponsiveDialogDescription,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog'
import { useAiQuota } from '@/modules/model/flows/components/quota/use-ai-quota'
import useAtsStore, { useAtsReport } from '../../../store'
import { ANALYSIS_COST } from '../../../const'
import AnalysisProgress from './progress'

interface AnalysisDialogProps {
  open: boolean
  retrySave: boolean
  onClose: (viewReport?: boolean) => void
  onRetry: () => void
  opener: HTMLElement | null
}

export function AnalysisDialog({
  open,
  retrySave,
  onClose,
  onRetry,
  opener,
}: AnalysisDialogProps) {
  const progress = useAtsStore((s) => s.analysisState)
  const { error } = progress
  const { connection, quota } = useAiQuota()
  const showCost = !connection && !quota?.unlimited
  const local = useAtsStore((s) => s.selectedResumeType === 'offline')
  const { option, report: current } = useAtsReport()
  const name = option?.display_name
  const report = current?.id === progress.reportId ? current : null

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      returnFocusTo={opener}
      contentClassName='gap-0 rounded-2xl sm:max-w-[28rem] data-[swipe-axis=y]:[--drawer-content-height:auto] data-[swipe-axis=y]:[--drawer-content-max-height:92dvh]'
    >
      <header className='flex min-w-0 shrink-0 items-start justify-between gap-2 px-5 pt-2 pb-4 md:px-6 md:pt-5 md:pr-14'>
        <div className='min-w-0 space-y-1.5'>
          <ResponsiveDialogTitle className='text-lg font-semibold'>
            ATS 分析过程
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription className='flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground'>
            <FileText aria-hidden className='size-4 shrink-0' />
            <span className='truncate' title={name}>
              {name || '未命名简历'}
            </span>
          </ResponsiveDialogDescription>
        </div>
        <Button
          variant='ghost'
          size='icon-sm'
          className='md:hidden'
          aria-label='关闭分析过程'
          onClick={() => onClose()}
        >
          <X />
        </Button>
      </header>
      <AnalysisProgress progress={progress} report={report} />
      <footer className='flex shrink-0 flex-wrap items-center justify-end gap-3 border-t px-5 py-4 pb-[max(env(safe-area-inset-bottom),1rem)] md:px-6'>
        {report ? (
          <Button className='max-md:w-full' onClick={() => onClose(true)}>
            查看报告 <ArrowRight />
          </Button>
        ) : retrySave ? (
          <Button onClick={onRetry}>
            <RefreshCcw /> 重试保存
          </Button>
        ) : error ? (
          <>
            {(local || connection) && (
              <span className='mr-auto min-w-0 text-xs text-muted-foreground wrap-anywhere'>
                {local && '本地简历将上传云端。'}
                {connection && personalServiceNotice(connection, '简历正文')}
              </span>
            )}
            <Button onClick={onRetry}>
              <RefreshCcw /> 重新检测
              {showCost && (
                <span className='border-l border-current/30 pl-2 text-xs'>
                  {ANALYSIS_COST} 点
                </span>
              )}
            </Button>
          </>
        ) : (
          <>
            <span className='mr-auto text-xs text-muted-foreground'>
              收起后检测会继续
            </span>
            <Button variant='outline' onClick={() => onClose()}>
              收起
            </Button>
          </>
        )}
      </footer>
    </ResponsiveDialog>
  )
}
