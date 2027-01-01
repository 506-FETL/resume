import type { Issue } from './source-document/utils'
import type { Suggestion } from '../../types'
import { Check, ChevronDown, Minus, Plus, Pencil } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { isSuggestionReadyToApply } from '@/modules/optimization/domain/ats/result/suggestion-readiness'
import { cn } from '@/lib/utils'
import { severityConfig } from '../../const'
import { useIssueSave } from '../../hooks/use-issue-save'
import { fieldName } from '../advanced-tools/analysis-rules/suggestions'
import { SuggestionValueRenderer } from './custom-editor/renderer'
import { ValueEditor } from './custom-editor/deferred'
import IssueFix from './issue-fix-dialog'

interface Props {
  issue: Issue
  expanded: boolean
  onExpand: (open: boolean) => void
  onSaved: () => void
  canApply: boolean
  stale: boolean
  synced: boolean
}

export default function FindingItem({
  issue,
  expanded,
  onExpand,
  onSaved,
  canApply,
  stale,
  synced,
}: Props) {
  const { finding, severity, done } = issue
  const reduced = useReducedMotion()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [draft, setDraft] = useState<string>()
  const [opener, setOpener] = useState<HTMLElement | null>(null)

  const { apply, saving, error, clearError } = useIssueSave(issue, () => {
    setOpener(null)
    setDraft(undefined)
    onSaved()
  })

  const config = severityConfig[severity]
  const suggestions = finding.fix.suggestions
  const pending = suggestions.filter((s) => !s.fixed)
  const first = done ? suggestions[0] : pending[0]
  const rich = first?.valueType === 'html_string'

  const inline =
    (first?.valueType === 'string' || rich) && pending.length === 1 && !stale

  const editing = inline && draft !== undefined && !synced

  const candidate: Suggestion = editing
    ? { ...first, after: draft, requiresUserInput: false }
    : first

  const ready =
    !!candidate &&
    isSuggestionReadyToApply(candidate) &&
    (!editing || draft !== first.before)

  const canSave = canApply && !stale && !!pending.length
  const location = fieldName(first?.locate ?? finding.locate)
  const reason = finding.why.summary || finding.fix.summary

  function saveInline() {
    apply(suggestions.map((s) => (s === first ? candidate : s)))
  }

  function edit() {
    clearError()
    setDraft(ready ? String(first.after) : String(first.before ?? ''))
  }

  return (
    <Collapsible open={expanded} onOpenChange={onExpand} className='min-w-0'>
      <CollapsibleTrigger asChild>
        <Button
          ref={triggerRef}
          data-issue={issue.id}
          variant='ghost'
          className='group h-auto min-h-16 w-full justify-start gap-2.5 rounded-none px-4 py-4 text-left whitespace-normal aria-expanded:bg-transparent sm:px-5'
        >
          {done ? (
            <Check className='text-emerald-600' />
          ) : (
            <config.icon className={cn('size-[17px]', config.textColor)} />
          )}
          <span
            className={cn(
              'min-w-0 flex-1 text-[15px] leading-6 font-semibold wrap-anywhere',
              done && 'font-medium text-muted-foreground',
            )}
          >
            {finding.title}
          </span>
          <span
            className={cn(
              'shrink-0 text-xs font-normal',
              done
                ? 'text-emerald-700 dark:text-emerald-400'
                : config.badgeText,
            )}
          >
            {done ? '已处理' : config.label}
          </span>
          <ChevronDown
            className={cn(
              'size-4 text-muted-foreground group-aria-expanded:rotate-180',
              !reduced && 'transition-transform duration-(--ui-motion-base)',
            )}
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent
        aria-hidden={!expanded}
        inert={!expanded}
        style={reduced ? { animationDuration: '0s' } : undefined}
      >
        <div className='space-y-4 px-4 pb-5 text-sm leading-6 wrap-anywhere sm:pr-5 sm:pl-[3rem]'>
          {reason && <p className='text-muted-foreground'>{reason}</p>}
          {first ? (
            <div className='min-w-0 space-y-1.5'>
              <div className='text-xs leading-5 text-muted-foreground'>
                {location}
              </div>
              <div className='overflow-hidden rounded-lg border text-[13px]'>
                <div className='flex items-start gap-2 bg-muted/45 px-3 py-2.5'>
                  <Minus
                    aria-label='修改前'
                    className='mt-1 size-4 shrink-0 text-muted-foreground'
                  />
                  <div className='min-w-0 flex-1 text-muted-foreground'>
                    <SuggestionValueRenderer
                      value={first.before}
                      valueType={first.valueType}
                    />
                  </div>
                </div>
                {editing && rich ? (
                  <div inert={saving} className='border-t p-2'>
                    <ValueEditor
                      value={draft}
                      valueType='html_string'
                      onChange={(html) => {
                        clearError()
                        setDraft(String(html))
                      }}
                    />
                  </div>
                ) : editing ? (
                  <Textarea
                    autoFocus
                    aria-label={'修改' + first.locate.fieldLabel}
                    value={draft}
                    readOnly={saving}
                    onChange={(event) => {
                      clearError()
                      setDraft(event.target.value)
                    }}
                    placeholder={first.locate.fieldLabel}
                    className='min-h-20 rounded-t-none p-3 leading-6'
                  />
                ) : (
                  <div className='flex items-start gap-2 border-t border-emerald-600/10 bg-emerald-500/[0.07] px-3 py-2.5'>
                    <Plus
                      aria-label='修改后'
                      className='mt-1 size-4 shrink-0 text-emerald-600'
                    />
                    <div className='min-w-0 flex-1'>
                      <SuggestionValueRenderer
                        value={first.after}
                        valueType={first.valueType}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p>{finding.fix.summary}</p>
          )}
          {stale && (
            <p className='text-amber-700 dark:text-amber-300'>
              原文已变化，请重新检测。
            </p>
          )}
          {synced && !done && !error && (
            <p className='text-muted-foreground'>
              简历内容已一致，只需同步报告。
            </p>
          )}
          {!opener && error && (
            <p role='alert' className='text-destructive'>
              {error}
            </p>
          )}
          {first && (
            <div className='flex flex-wrap items-center justify-between gap-2'>
              {editing ? (
                <Button
                  size='sm'
                  variant='ghost'
                  disabled={saving}
                  onClick={() => {
                    setDraft(undefined)
                    clearError()
                    triggerRef.current?.focus()
                  }}
                >
                  取消
                </Button>
              ) : (
                <Button
                  size='sm'
                  variant={inline || done || stale ? 'ghost' : 'default'}
                  disabled={saving}
                  className={cn(
                    (inline || done || stale) &&
                      '-ml-2 px-2 text-muted-foreground',
                  )}
                  onClick={(event) => {
                    clearError()
                    // WebKit 鼠标点击按钮时不会自动聚焦，先让详情弹窗记住入口。
                    event.currentTarget.focus({ preventScroll: true })
                    setOpener(event.currentTarget)
                  }}
                >
                  {inline || done || stale
                    ? '查看详情'
                    : pending.length > 1
                      ? '核对 ' + pending.length + ' 条修改'
                      : '核对修改'}
                </Button>
              )}
              {inline && (
                <div className='ml-auto flex flex-wrap justify-end gap-2'>
                  {!editing && !synced && (
                    <Button
                      size='sm'
                      variant='outline'
                      onClick={edit}
                      disabled={saving}
                    >
                      <Pencil className='size-3.5' />
                      {ready ? '编辑' : '补充内容'}
                    </Button>
                  )}
                  <Button
                    size='sm'
                    disabled={!ready || !canSave || saving}
                    aria-busy={saving}
                    onClick={saveInline}
                  >
                    {saving ? <Spinner /> : <Check />}
                    {synced ? '同步报告' : '应用修改'}
                  </Button>
                </div>
              )}
              <IssueFix
                finding={finding}
                opener={opener}
                open={!!opener}
                canApply={canSave}
                saving={saving}
                error={error}
                apply={apply}
                onClose={() => {
                  clearError()
                  setOpener(null)
                }}
              />
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
