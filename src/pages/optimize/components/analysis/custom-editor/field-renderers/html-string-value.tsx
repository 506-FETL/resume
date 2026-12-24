import type { FieldRendererProps } from './types'
import { parseSanitizedHtml } from '@/lib/html/safe-html'
import { cn } from '@/lib/utils'
import { isEmptyValue } from '@/pages/optimize/utils'
import { EmptyValue } from './types'

export function HtmlStringValue({
  value,
  variant,
}: FieldRendererProps<string>) {
  if (isEmptyValue(value)) return <EmptyValue />

  return (
    <div
      className={cn(
        'prose prose-sm max-w-none wrap-anywhere text-[13px] leading-6 dark:prose-invert',
        '[&_p]:my-1 [&_ul]:my-1 [&_li]:my-0.5',
        variant === 'before' && 'text-foreground/80',
      )}
    >
      {parseSanitizedHtml(value)}
    </div>
  )
}
