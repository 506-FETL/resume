import type { EditAction } from '.'
import { GitBranch } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { RESUME_BADGE_COLORS } from '@/modules/template/flows/preview/badge'

export interface VariantBadgeProps {
  parentName: string | null
  matchRate: number | null
  edit: EditAction
}

export function VariantBadge({
  parentName,
  matchRate,
  edit,
}: VariantBadgeProps) {
  const pct = matchRate == null ? null : `${Math.round(matchRate * 100)}%`
  const source = parentName ? `，派生自 ${parentName}` : ''

  return (
    <Badge
      asChild
      variant='outline'
      className={cn('shrink-0 gap-1', RESUME_BADGE_COLORS.variant)}
    >
      <button
        type='button'
        disabled={edit.disabled}
        onClick={edit.run}
        aria-label={`编辑岗位定制简历${source}${pct ? `，关键词匹配度 ${pct}` : ''}`}
      >
        <GitBranch aria-hidden /> {pct ? `匹配 ${pct}` : '岗位定制'}
      </button>
    </Badge>
  )
}
