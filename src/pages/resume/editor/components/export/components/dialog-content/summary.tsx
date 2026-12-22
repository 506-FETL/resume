import type {
  CheckTarget,
  ResumeCheckIssue,
} from '@/modules/optimization/domain/checks/types'
import type { CheckFilter, ProofreadStatus } from '../../../../store/checks'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { SECTION_LABELS } from '@/modules/optimization/domain/preparation/const'
import { CHECK_LEVELS } from '../../../../utils/check-presentation'
import { getCheckCategories } from '../../utils'

interface ExportSummaryProps {
  issues: ResumeCheckIssue[]
  aiEvidence: CheckTarget[]
  rules: 'checking' | 'ready' | 'error'
  source: 'loading' | 'ready' | 'error'
  proofread: ProofreadStatus
  disabled: boolean
  viewChecks: (filter: CheckFilter, issueId?: string) => void
}

export function ExportSummary({
  issues,
  aiEvidence,
  rules,
  source,
  proofread,
  disabled,
  viewChecks,
}: ExportSummaryProps) {
  const reduced = useReducedMotion()
  const pending = issues.filter((issue) => !issue.resolved)
  const ready = rules === 'ready' && source === 'ready'
  const sourcesKnown = ready && aiEvidence.length > 0
  const levels = ['error', 'warning', 'suggestion'] as const

  return (
    <div className='border-t pt-3 text-sm'>
      <div
        role='status'
        className='space-y-1 text-xs leading-5 text-muted-foreground'
      >
        {rules === 'checking' && <p>正在检查当前简历，可继续导出。</p>}
        {rules === 'error' && <p>本地检查未完成，可继续导出。</p>}
        {source === 'error' && (
          <p>来源记录读取失败，暂时无法核对示例和 AI 内容。</p>
        )}
        {source === 'loading' && <p>正在读取示例和 AI 来源记录。</p>}
        {proofread === 'running' && <p>AI 正在校对文字，可继续导出。</p>}
        {proofread === 'error' && <p>AI 文字校对失败，可继续导出。</p>}
        {proofread === 'stale' && <p>内容已修改，之前的 AI 校对结果已失效。</p>}
        {ready && !pending.length && !sourcesKnown && (
          <p>本地检查未发现待处理问题。</p>
        )}
      </div>
      {(['error', 'example', 'warning', 'suggestion'] as const).map((group) => {
        const examples = group === 'example'
        const severity = examples ? 'warning' : group

        const items = pending.filter((issue) =>
          examples
            ? issue.kind === 'example'
            : issue.kind !== 'example' && issue.severity === severity,
        )

        if (!items.length) return null

        const level = CHECK_LEVELS[severity]

        return (
          <div
            key={group}
            data-export-severity={severity}
            className='flex items-start gap-2 py-2'
          >
            <div className='min-w-0 flex-1'>
              <p
                className={
                  examples ? 'font-medium' : `font-medium ${level.color}`
                }
              >
                {examples
                  ? `还有 ${items.length} 处示例内容`
                  : `${level.label} ${items.length} 项`}
              </p>
              <p className='mt-1 text-xs leading-5 text-muted-foreground'>
                {examples
                  ? '投递前请核对姓名、联系方式和经历。'
                  : getCheckCategories(items)}
              </p>
            </div>
            <Button
              variant='outline'
              size='sm'
              disabled={disabled}
              onClick={() => viewChecks(severity, items[0].id)}
            >
              {examples ? '逐项查看' : `查看${level.label}`}
            </Button>
          </div>
        )
      })}
      {sourcesKnown && (
        <p className='py-2'>
          有 {aiEvidence.length} 处内容使用过 AI，请核实原文。
        </p>
      )}
      {(source === 'error' ||
        rules === 'error' ||
        proofread === 'error' ||
        proofread === 'stale') && (
        <Button
          size='sm'
          variant='outline'
          disabled={disabled}
          onClick={() => viewChecks('all')}
        >
          前往检查并重试
        </Button>
      )}
      <Collapsible className='mt-2'>
        <CollapsibleTrigger asChild>
          <Button
            variant='ghost'
            size='sm'
            className='group w-full justify-between px-0 text-muted-foreground hover:bg-transparent'
            disabled={disabled}
          >
            查看完整检查结果
            <ChevronDown
              className='transition-transform ease-(--ui-motion-enter-ease) group-data-[state=open]:rotate-180'
              style={{ transitionDuration: `${reduced ? 0 : DURATION.base}s` }}
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent style={reduced ? { animation: 'none' } : undefined}>
          <div className='space-y-2 py-2 text-xs leading-5 text-muted-foreground'>
            {ready && (
              <p>
                {levels
                  .map(
                    (level) =>
                      `${CHECK_LEVELS[level].label} ${pending.filter((issue) => issue.severity === level).length}`,
                  )
                  .join(' · ')}
              </p>
            )}
            {issues.map((issue) => (
              <p key={issue.id}>
                {SECTION_LABELS[issue.section]} · {issue.title}
                {issue.resolved ? '（已处理）' : ''}
              </p>
            ))}
            {ready && !sourcesKnown && <p>未记录 AI 生成内容。</p>}
            {sourcesKnown &&
              aiEvidence.map(({ section, path, quote }) => (
                <p key={`${section}:${path}`} className='break-words'>
                  AI 来源 · {SECTION_LABELS[section]} · {quote}
                </p>
              ))}
            {proofread === 'idle' && <p>尚未运行 AI 文字校对。</p>}
            {proofread === 'ready' && <p>AI 文字校对已完成。</p>}
            <Button
              size='sm'
              variant='outline'
              disabled={disabled}
              onClick={() => viewChecks('all')}
            >
              打开检查面板
            </Button>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
