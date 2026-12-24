import { diffChars } from 'diff'
import { useMemo } from 'react'
import type { Suggestion } from '@/pages/optimize/types'
import { changedSentences } from './sentences'
import { suggestionNeedsUserInput } from '@/modules/optimization/domain/ats/result/suggestion-readiness'
import { SuggestionCompareCard } from '../../analysis/custom-editor/renderer'

function ChangedLine({ from, to }: { from: string; to: string }) {
  const changes = diffChars(from, to, { maxEditLength: 120 })

  if (!changes || changes.length > 12)
    return (
      <>
        <del className='block text-muted-foreground'>{from}</del>
        <ins className='block text-emerald-800 no-underline dark:text-emerald-300'>
          {to}
        </ins>
      </>
    )

  let offset = 0

  return (
    <>
      {changes.map((part) => {
        offset += part.value.length

        return part.added ? (
          <ins
            key={offset}
            className='rounded-sm bg-emerald-100 px-0.5 font-medium text-emerald-950 no-underline dark:bg-emerald-950 dark:text-emerald-200'
          >
            {part.value}
          </ins>
        ) : part.removed ? (
          <del key={offset} className='text-muted-foreground'>
            {part.value}
          </del>
        ) : (
          part.value
        )
      })}
    </>
  )
}

export function TextChanges({ suggestion }: { suggestion: Suggestion }) {
  const { valueType } = suggestion
  const needs = suggestionNeedsUserInput(suggestion)

  const changes = useMemo(
    () =>
      valueType === 'string' || valueType === 'html_string'
        ? changedSentences(suggestion)
        : null,
    [suggestion, valueType],
  )

  if (!changes) return needs ? null : <SuggestionCompareCard {...suggestion} />
  if (!needs && changes.from.join('\n') === changes.to.join('\n'))
    return <SuggestionCompareCard {...suggestion} />

  const { from, to } = changes
  const count = needs ? from.length : Math.max(from.length, to.length)

  if (!count) return null

  return (
    <div
      className='space-y-2 text-[15px] leading-7 wrap-anywhere select-text'
      aria-label={needs ? '相关原文' : '修改对照'}
    >
      {Array.from({ length: count }, (_, i) => (
        <p key={i}>
          {needs ? (
            from[i]
          ) : (
            <ChangedLine from={from[i] ?? ''} to={to[i] ?? ''} />
          )}
        </p>
      ))}
    </div>
  )
}
