import { PaperSkeleton } from '@/components/loading-skeleton'
import type {
  ExampleRef,
  TemplateCardSummary,
} from '@/modules/template/contracts/source'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { exampleKey } from '@/modules/template/contracts/catalog-keys'
import { cn } from '@/lib/utils'
import { TEMPLATE_PREVIEW_ROOT_MARGIN } from '../../const'
import { useTemplateIntersection } from '@/modules/template/flows/catalog/hooks/use-template-intersection'
import { useTemplatePreview } from '@/modules/template/flows/catalog/hooks/use-template-preview'

export default function CardPreview({
  item,
  example,
  preview,
}: {
  item: TemplateCardSummary
  example: ExampleRef
  preview?: TemplateCardSummary['defaultPreview']
}) {
  const { ref, inRange } = useTemplateIntersection(
    TEMPLATE_PREVIEW_ROOT_MARGIN,
    true,
  )

  const { url, status, retry } = useTemplatePreview(preview, inRange)

  return (
    <div
      ref={ref}
      className={cn(
        'aspect-[210/297]',
        status === 'error' && 'pointer-events-none relative z-10',
      )}
      aria-label={`${item.name}首页预览`}
      data-preview-status={status}
    >
      {url ? (
        <img
          key={exampleKey(example)}
          src={url}
          alt={`${item.name}首页静态预览`}
          width={preview?.asset.width}
          height={preview?.asset.height}
          className='aspect-[210/297] w-full object-cover object-top'
        />
      ) : status === 'loading' || status === 'idle' ? (
        <PaperSkeleton label={`正在加载${item.name}缩略图`} compact />
      ) : (
        <div className='flex h-full flex-col items-center justify-center gap-2 bg-card text-muted-foreground'>
          <FileText aria-hidden className='size-6' />
          {status === 'error' ? (
            <Button
              size='xs'
              variant='outline'
              className='pointer-events-auto'
              onClick={retry}
            >
              重试缩略图
            </Button>
          ) : (
            <span className='text-xs'>暂无缩略图</span>
          )}
        </div>
      )}
    </div>
  )
}
