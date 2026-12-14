import type { WritingSample } from '../shared/resume'
import { ArrowDownToLine } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { keywordPattern } from '../shared/matches'

interface SourcePickerProps {
  samples: WritingSample[]
  words: string[]
  onQuote: (text: string) => void
}

export function SourcePicker({ samples, words, onQuote }: SourcePickerProps) {
  const [key, setKey] = useState('')
  const patterns = words.map(keywordPattern)

  const source =
    samples.find((item) => item.key === key) ??
    samples.find((item) =>
      patterns.some((pattern) => pattern.test(item.text)),
    ) ??
    samples[0]

  if (!source) return null

  return (
    <section className='min-w-0 space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h4 className='font-medium'>简历原文</h4>
        <Button size='sm' variant='ghost' onClick={() => onQuote(source.text)}>
          <ArrowDownToLine />
          引用原文
        </Button>
      </div>
      {samples.length === 1 ? (
        <p className='text-sm font-medium'>{source.label}</p>
      ) : (
        <Select value={source.key} onValueChange={setKey}>
          <SelectTrigger
            aria-label='选择经历原文'
            className='w-full min-w-0 text-left [&_[data-slot=select-value]]:min-w-0'
          >
            <SelectValue>
              <span className='truncate'>{source.label}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent
            position='popper'
            align='start'
            className='max-h-[min(16rem,var(--radix-select-content-available-height))] w-(--radix-select-trigger-width) max-w-[calc(100vw-2rem)]'
          >
            {samples.map((item) => (
              <SelectItem
                value={item.key}
                key={item.key}
                textValue={item.label}
                className='py-2 [&>span:last-child]:min-w-0'
              >
                <span className='min-w-0'>
                  <span className='block truncate'>{item.label}</span>
                  {item.detail && (
                    <span className='mt-0.5 block truncate text-xs text-muted-foreground'>
                      {item.detail}
                    </span>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <blockquote className='border-l-2 pl-3 leading-7 whitespace-pre-wrap wrap-anywhere text-foreground/85 select-text'>
        {source.text}
      </blockquote>
    </section>
  )
}
