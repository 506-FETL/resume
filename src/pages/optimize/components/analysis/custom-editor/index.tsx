import type { Suggestion } from '@/pages/optimize/types'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { deepEqual } from '@/modules/optimization/domain/ats/result/values'
import SuggestionEditCard from './card'

interface SuggestionEditorProps {
  suggestions: Suggestion[]
  originalSuggestions: Suggestion[]
  onChange: (suggestions: Suggestion[]) => void
}

export default function CustomEditor({
  suggestions,
  originalSuggestions,
  onChange,
}: SuggestionEditorProps) {
  const modified = suggestions.map(
    (item, index) => !deepEqual(item, originalSuggestions[index]),
  )

  function change(index: number, suggestion: Suggestion) {
    const next = [...suggestions]

    next[index] = suggestion
    onChange(next)
  }

  return (
    <div className='min-w-0 space-y-4'>
      {modified.filter(Boolean).length > 1 && (
        <div className='flex justify-end'>
          <Button
            variant='ghost'
            size='sm'
            onClick={() => onChange(originalSuggestions)}
          >
            <RotateCcw />
            全部还原
          </Button>
        </div>
      )}
      {suggestions.map((suggestion, index) => (
        <SuggestionEditCard
          key={
            suggestion.locate.path +
            ':' +
            suggestion.kind +
            ':' +
            suggestion.reason
          }
          suggestion={suggestion}
          onChange={(value) => change(index, value)}
          onReset={() => change(index, originalSuggestions[index])}
          isModified={modified[index]}
        />
      ))}
    </div>
  )
}
