import { RefreshCcw, Search } from 'lucide-react'
import { Spinner } from '@/components/ui/spinner'
import { Button } from '@/components/ui/button'
import useAtsStore from '../../../store'

interface AnalysisActionsProps {
  hasAnalysis: boolean
  hasReport: boolean
  isProcessing: boolean
  onViewAnalysis: () => void
  onStartAnalysis: () => void
}

export function AnalysisActions({
  hasAnalysis,
  hasReport,
  isProcessing,
  onViewAnalysis,
  onStartAnalysis,
}: AnalysisActionsProps) {
  const selectedResumeId = useAtsStore((s) => s.selectedResumeId)
  const analyzingSelection = isProcessing && hasAnalysis

  return (
    <>
      {hasAnalysis && (
        <Button variant='secondary' size='sm' onClick={onViewAnalysis}>
          <Search />
          查看分析
        </Button>
      )}

      <Button
        variant='default'
        size='sm'
        onClick={onStartAnalysis}
        disabled={isProcessing || !selectedResumeId}
        aria-busy={analyzingSelection}
      >
        {analyzingSelection ? <Spinner aria-hidden /> : <RefreshCcw />}
        {analyzingSelection ? '检测中' : hasReport ? '重新检测' : '开始检测'}
      </Button>
    </>
  )
}
