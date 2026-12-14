import type { ComponentProps } from 'react'
import type { Finding, Suggestion } from '../../../types'
import { useLayoutEffect } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { hasUnresolvedSuggestionInput } from '@/lib/ats/result/suggestion-readiness'
import { CustomEditor } from '../custom-editor/deferred'
import { SuggestionCompareCard } from '../custom-editor/renderer'
import { fieldName } from '../../advanced-tools/shared/suggestions'

const CodeComparison = createDeferredComponent<
  ComponentProps<typeof import('./code-comparison').default>
>(() => import('./code-comparison'), '代码对比')

interface Props {
  finding: Finding
  suggestions: Suggestion[]
  saving: boolean
  onChange: (suggestions: Suggestion[]) => void
  onReadyChange: (ready: boolean) => void
}

export default function IssueFixContent({
  finding,
  suggestions,
  saving,
  onChange,
  onReadyChange,
}: Props) {
  const pending = suggestions.filter((s) => !s.fixed)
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
      className='min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 text-sm leading-6 wrap-anywhere sm:p-6'
    >
      <div className='space-y-2'>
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
      <Tabs defaultValue={needsInput ? 'edit' : 'summary'} className='gap-4'>
        <TabsList className='w-full sm:w-auto'>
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
              <h4 className='font-semibold'>{fieldName(s.locate)}</h4>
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
