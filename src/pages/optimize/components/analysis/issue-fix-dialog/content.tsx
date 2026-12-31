import type { ComponentProps } from 'react'
import type { Finding, Suggestion } from '../../../types'
import { useLayoutEffect } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { hasUnresolvedSuggestionInput } from '@/modules/optimization/domain/ats/result/suggestion-readiness'
import { CustomEditor } from '../custom-editor/deferred'
import { SuggestionCompareCard } from '../custom-editor/renderer'
import { fieldName } from '../../advanced-tools/analysis-rules/suggestions'

const CodeComparison = createDeferredComponent<
  ComponentProps<typeof import('./code-comparison').default>
>(() => import('./code-comparison'), '代码对比')

interface Props {
  editable: boolean
  finding: Finding
  suggestions: Suggestion[]
  saving: boolean
  onChange: (suggestions: Suggestion[]) => void
  onReadyChange: (ready: boolean) => void
}

export default function IssueFixContent({
  finding,
  editable,
  suggestions,
  saving,
  onChange,
  onReadyChange,
}: Props) {
  const pending = editable ? suggestions.filter((s) => !s.fixed) : []
  const needsInput = hasUnresolvedSuggestionInput(pending)

  const description = [
    ...new Set([finding.why.summary, finding.fix.summary]),
  ].filter(Boolean)

  useLayoutEffect(() => {
    onReadyChange(true)

    return () => onReadyChange(false)
  }, [onReadyChange])

  return (
    <div
      inert={saving}
      className='min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 pt-0 text-sm leading-6 wrap-anywhere sm:px-6 sm:pb-6'
    >
      <div className='space-y-1 pt-4 sm:pt-5'>
        {description.map((text) => (
          <p key={text}>{text}</p>
        ))}
        {!!finding.fix.steps.length && (
          <ol className='list-decimal space-y-1 pl-5 text-muted-foreground'>
            {[...new Set(finding.fix.steps)].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        )}
      </div>
      <Tabs defaultValue={needsInput ? 'edit' : 'summary'} className='gap-3'>
        <TabsList className='sticky top-0 z-10 w-full ring-4 ring-popover'>
          <TabsTrigger value='summary'>修改对比</TabsTrigger>
          {!!pending.length && <TabsTrigger value='edit'>自定义</TabsTrigger>}
          <TabsTrigger value='code'>查看代码</TabsTrigger>
        </TabsList>
        <TabsContent value='summary' className='space-y-5'>
          {suggestions.map((s) => (
            <div
              key={s.locate.path + ':' + s.kind + ':' + s.reason}
              className='space-y-2'
            >
              <h4 className='flex flex-wrap items-center gap-2 font-semibold'>
                {fieldName(s.locate)}
                {s.fixed && (
                  <span className='text-xs font-medium text-emerald-700 dark:text-emerald-400'>
                    已处理
                  </span>
                )}
              </h4>
              {s.reason && !description.includes(s.reason) && (
                <p className='text-[13px] leading-5 text-muted-foreground'>
                  {s.reason}
                </p>
              )}
              <SuggestionCompareCard {...s} />
            </div>
          ))}
        </TabsContent>
        <TabsContent value='edit'>
          <CustomEditor
            originalSuggestions={finding.fix.suggestions}
            suggestions={suggestions}
            onChange={onChange}
          />
        </TabsContent>
        <TabsContent value='code'>
          <CodeComparison suggestions={suggestions} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
