import { personalServiceNotice } from '@/modules/model/flows/personal-service-notice'
import { RefreshCcw, Search } from 'lucide-react'
import { Spinner } from '@/components/ui/spinner'
import { useAiQuota } from '@/modules/model/flows/components/quota/use-ai-quota'
import { Button } from '@/components/ui/button'
import useAtsStore from '../../../store'
import { ANALYSIS_COST } from '../../../const'

interface AnalysisActionsProps {
  hasAnalysis: boolean
  hasReport: boolean
  retrySave: boolean
  isProcessing: boolean
  onViewAnalysis: () => void
  onStartAnalysis: () => void
}

export function AnalysisActions({
  hasAnalysis,
  hasReport,
  retrySave,
  isProcessing,
  onViewAnalysis,
  onStartAnalysis,
}: AnalysisActionsProps) {
  const selectedResumeId = useAtsStore((s) => s.selectedResumeId)
  const local = useAtsStore((s) => s.selectedResumeType === 'offline')
  const { connection, quota } = useAiQuota()
  const showNotice = !isProcessing && !retrySave && (local || connection)
  const analyzingSelection = isProcessing && hasAnalysis

  const showCost =
    !connection && !quota?.unlimited && !analyzingSelection && !retrySave

  const label = analyzingSelection
    ? '检测中'
    : retrySave
      ? '重试保存'
      : hasReport
        ? '重新检测'
        : '开始检测'

  return (
    <>
      {hasAnalysis && (
        <Button
          id='optimize-view-analysis'
          className='max-sm:ml-auto'
          variant='secondary'
          size='sm'
          onClick={onViewAnalysis}
        >
          <Search />
          查看分析
        </Button>
      )}

      {showNotice && (
        <span
          id='analysis-notice'
          className='min-w-0 text-xs text-muted-foreground wrap-anywhere max-sm:order-2 max-sm:w-full max-sm:text-right'
        >
          {local && '本地简历将上传云端。'}
          {connection && personalServiceNotice(connection, '简历正文')}
        </span>
      )}
      <Button
        id='optimize-start-analysis'
        className={hasAnalysis ? undefined : 'max-sm:ml-auto'}
        variant='default'
        size='sm'
        onClick={onStartAnalysis}
        disabled={isProcessing || !selectedResumeId}
        aria-label={label}
        aria-describedby={
          [showNotice && 'analysis-notice', showCost && 'analysis-cost']
            .filter(Boolean)
            .join(' ') || undefined
        }
        aria-busy={analyzingSelection}
      >
        {analyzingSelection ? <Spinner aria-hidden /> : <RefreshCcw />}
        {label}
        {showCost && (
          <span
            id='analysis-cost'
            className='ml-1 border-l border-current/25 pl-2 text-xs font-normal opacity-80'
          >
            <span className='sr-only'>消耗额度</span>
            {ANALYSIS_COST} 点
          </span>
        )}
      </Button>
    </>
  )
}
