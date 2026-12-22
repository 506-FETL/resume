import { useId, useState } from 'react'
import { PencilLine, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { valueContainsUserInputPlaceholder } from '@/modules/optimization/domain/ats/result/suggestion-readiness'
import { cn } from '@/lib/utils'
import type { passageFields } from './sentences'

interface PassageProps {
  position: number
  original: string
  text: string
  onChange: (value: string) => void
}

function Passage({ position, original, text, onChange }: PassageProps) {
  const [editing, setEditing] = useState(false)
  const reduced = useReducedMotion()
  const descriptionId = useId()
  const changed = text !== original
  const open = editing || changed
  const action = changed ? '还原' : editing ? '取消改写' : '改写这句'
  const number = '第' + position + '句'

  const error = !text.trim()
    ? '这句不能为空，请补全内容或还原原句。'
    : valueContainsUserInputPlaceholder(text)
      ? '请把占位文字换成自己的经历。'
      : null

  return (
    <li className='space-y-1.5 py-4'>
      <div className='flex items-center justify-between gap-3'>
        <span
          className={cn(
            'text-[13px] font-medium text-muted-foreground',
            changed && !error && 'text-emerald-700 dark:text-emerald-400',
          )}
        >
          {open ? '第 ' + position + ' 句' : '原句 ' + position}
          {changed && !error && ' · 已修改'}
        </span>
        <Button
          size='sm'
          variant={open ? 'ghost' : 'outline'}
          className='h-9 shadow-none md:h-8'
          aria-label={open ? action + number : '改写这句，原句 ' + position}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })

            if (changed) onChange(original)

            setEditing(!open)
          }}
        >
          {changed ? <Undo2 /> : !open && <PencilLine />}
          {action}
        </Button>
      </div>
      {open ? (
        <Textarea
          autoFocus
          aria-label={'修改' + number}
          aria-invalid={!!error}
          aria-describedby={error ? descriptionId : undefined}
          value={text}
          rows={2}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            'min-h-20 resize-none rounded-lg px-3.5 py-3 leading-7 shadow-none focus:border-foreground/70 md:text-[15px]',
            !reduced && 'animate-in fade-in duration-(--ui-motion-fast)',
          )}
        />
      ) : (
        <p className='text-[15px] leading-7 whitespace-pre-wrap select-text'>
          {original}
        </p>
      )}
      {open && error && (
        <p id={descriptionId} role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
    </li>
  )
}

interface PassageEditorProps {
  passages: ReturnType<typeof passageFields>
  originals: string[]
  onChange: (html: string) => void
}

export function PassageEditor({
  passages,
  originals,
  onChange,
}: PassageEditorProps) {
  return (
    <ol aria-label='建议改写的原句' className='divide-y'>
      {passages.map((passage, i) => (
        <Passage
          key={passage.index}
          position={i + 1}
          original={originals[i]}
          text={passage.text}
          onChange={(value) => onChange(passage.replace(value))}
        />
      ))}
    </ol>
  )
}
