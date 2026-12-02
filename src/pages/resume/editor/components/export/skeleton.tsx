import { Sparkles } from 'lucide-react'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { CHECK_LEVELS } from '../../utils/check-presentation'

export function ExportSummarySkeleton() {
  return (
    <LoadingRegion
      label='正在加载导出检查摘要'
      className='divide-y rounded-lg border px-4'
    >
      {[
        ...Object.values(CHECK_LEVELS),
        { label: 'AI 来源', icon: Sparkles, color: 'text-muted-foreground' },
      ].map(({ label, icon: Icon, color }) => (
        <div key={label} className='py-3'>
          <div className={`flex items-center gap-2 font-medium ${color}`}>
            <Icon className='size-4 shrink-0' aria-hidden />
            {label}
            {label !== 'AI 来源' && <Skeleton className='h-5 w-6' />}
          </div>
          <div className='mt-1 flex h-4 items-center'>
            <Skeleton className='h-2.5 w-32' />
          </div>
        </div>
      ))}
    </LoadingRegion>
  )
}
